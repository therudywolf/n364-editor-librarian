import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { MidiPorts, OpenedFile, ReceivedDump } from '../shared/ipc';
import type { Patch, SysExDump } from '../shared/korg/model';
import { parseFrame, buildParamChange, buildModeChange } from '../shared/korg/sysex';
import { funcLabel, Func, Mode } from '../shared/korg/constants';
import { parseSyx, serializeSyx } from '../shared/library/syxFile';
import { parseContainer, parsePcg, buildPcg } from '../shared/library/pcgFile';
import { parseAllData, buildAllData } from '../shared/korg/allData';
import {
  diffBanks,
  duplicatePatch,
  markSource,
  movePatch,
  removePatch,
  renamePatch,
  updatePatchRaw,
} from '../shared/library/library';
import { buildBankDump, verifyExportRoundTrip, type BankKind } from '../shared/korg/patchBank';
import { readParam, writeParam } from '../shared/korg/paramValue';
import type { ParamValue } from '../shared/korg/paramValue';
import { PROGRAM_PARAMS, COMBI_PARAMS, type ParamDef } from '../shared/korg/paramMap';
import { GLOBAL_PARAMS } from '../shared/korg/globalMap';
import { initProgram, initCombi, randomizePatch } from '../shared/korg/patchGen';
import { buildExl } from '../shared/library/exl';
import { exportNameList } from '../shared/library/nameList';
import { DeviceBar } from './components/DeviceBar';
import { LibraryView } from './components/LibraryView';
import { ProgramEditor } from './components/ProgramEditor';
import { SysExMonitor } from './components/SysExMonitor';
import {
  mirrorIndex,
  type BankDiffSummary,
  type HistorySnapshot,
  type LearnedChanges,
  type LogLine,
  type Reorder,
  type Selection,
} from './types';

let logId = 0;

/** localStorage key under which user-mapped realtime PARAM_CHANGE numbers persist. */
const LEARNED_CHANGES_KEY = 'n364.learnedChanges';

/**
 * Window (ms) over which incoming realtime PARAM_CHANGE numbers are collected
 * after the first one while learning, before the most frequent is bound.
 */
const LEARN_WINDOW_MS = 2500;

/** Read persisted learned realtime numbers from localStorage (best-effort). */
function loadLearnedChanges(): LearnedChanges {
  try {
    const raw = localStorage.getItem(LEARNED_CHANGES_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object') return {};
    const out: LearnedChanges = {};
    for (const [id, n] of Object.entries(parsed as Record<string, unknown>)) {
      if (typeof n === 'number' && Number.isFinite(n)) out[id] = n;
    }
    return out;
  } catch {
    return {};
  }
}

/** Maximum number of undo steps retained in history. */
const HISTORY_LIMIT = 50;

/** Count of params that are actually hardware-mapped for live edit (change!==undefined). */
const LIVE_MAPPED_COUNT =
  PROGRAM_PARAMS.filter((d) => d.change !== undefined).length +
  COMBI_PARAMS.filter((d) => d.change !== undefined).length;

/**
 * Reconstruct the received/loaded baseline for one bank from each patch's
 * `originalRaw`. The baseline name is re-derived from the original bytes so a
 * pure rename (name changed, bytes otherwise equal) is detected correctly.
 */
function baselineOf(patches: Patch[], list: BankKind): Patch[] {
  const defs = list === 'programs' ? PROGRAM_PARAMS : COMBI_PARAMS;
  const nameDef = defs.find((d) => d.id === 'name');
  return patches.map((patch) => {
    const raw = patch.originalRaw ?? patch.raw;
    const decoded = nameDef ? readParam(raw, nameDef) : patch.name;
    const name = typeof decoded === 'string' ? decoded : patch.name;
    return { ...patch, raw, name };
  });
}

/** Diff one bank against its baseline and pre-compute the row-highlight sets. */
function summarizeBank(patches: Patch[], list: BankKind): BankDiffSummary {
  const diff = diffBanks(baselineOf(patches, list), patches);
  return {
    diff,
    changed: new Set(diff.changed),
    renamed: new Set(diff.renamed),
    added: new Set(diff.added),
    removed: new Set(diff.removed),
  };
}

function asBytes(bytes: number[]): Uint8Array {
  return Uint8Array.from(bytes);
}

function parseOpenedFile(file: OpenedFile): SysExDump[] {
  const bytes = asBytes(file.bytes);
  const lower = file.name.toLowerCase();
  return lower.endsWith('.pcg') || lower.endsWith('.exl')
    ? parseContainer(bytes, file.name)
    : parseSyx(bytes, file.name);
}

export function App(): JSX.Element {
  const [ports, setPorts] = useState<MidiPorts>({ inputs: [], outputs: [], available: false });
  const [inIdx, setInIdx] = useState<number | null>(null);
  const [outIdx, setOutIdx] = useState<number | null>(null);
  const [programs, setPrograms] = useState<Patch[]>([]);
  const [combis, setCombis] = useState<Patch[]>([]);
  /** The single editable GLOBAL entity from the most recent ALL_DATA dump. */
  const [globalPatch, setGlobalPatch] = useState<Patch | null>(null);
  /** Trailing bytes of the most recent ALL_DATA dump, preserved for re-export. */
  const [trailingRaw, setTrailingRaw] = useState<Uint8Array | null>(null);
  const [dumps, setDumps] = useState<SysExDump[]>([]);
  const [selection, setSelection] = useState<Selection>(null);
  const [log, setLog] = useState<LogLine[]>([]);
  const [status, setStatus] = useState('Ready');
  const [isSending, setIsSending] = useState(false);
  const [liveEnabled, setLiveEnabled] = useState(false);
  const [listening, setListening] = useState(false);
  /** Raw bytes of the most recent received ALL_DATA (0x50) dump, if any. */
  const [allDataRaw, setAllDataRaw] = useState<Uint8Array | null>(null);

  /** User-mapped realtime PARAM_CHANGE numbers (paramId -> 14-bit number). */
  const [learnedChanges, setLearnedChanges] = useState<LearnedChanges>(loadLearnedChanges);
  /** The def id currently capturing a realtime number, or null when idle. */
  const [learningId, setLearningId] = useState<string | null>(null);

  // Bounded undo/redo history of {programs, combis} snapshots.
  const [undoStack, setUndoStack] = useState<HistorySnapshot[]>([]);
  const [redoStack, setRedoStack] = useState<HistorySnapshot[]>([]);
  // Latest state mirrors so history capture / restore always sees current data,
  // independent of stale closures inside individual callbacks.
  const programsRef = useRef(programs);
  const combisRef = useRef(combis);
  const globalRef = useRef(globalPatch);
  const undoRef = useRef(undoStack);
  const redoRef = useRef(redoStack);
  programsRef.current = programs;
  combisRef.current = combis;
  globalRef.current = globalPatch;
  undoRef.current = undoStack;
  redoRef.current = redoStack;

  // Mirror learn state into refs so the long-lived onMidiMessage subscription
  // (registered once) always sees the current learning id without re-binding.
  const learnedChangesRef = useRef(learnedChanges);
  const learningIdRef = useRef(learningId);
  learnedChangesRef.current = learnedChanges;
  learningIdRef.current = learningId;

  /**
   * In-flight MIDI-learn capture: the def id being learned, the histogram of
   * realtime param numbers seen during the window, and the close timer. Held in
   * a ref because it is mutated from the long-lived MIDI handler and the timeout.
   */
  const learnCapture = useRef<{
    id: string;
    counts: Map<number, number>;
    timer: ReturnType<typeof setTimeout>;
  } | null>(null);

  // Persist learned realtime numbers whenever they change (best-effort).
  useEffect(() => {
    try {
      localStorage.setItem(LEARNED_CHANGES_KEY, JSON.stringify(learnedChanges));
    } catch {
      /* ignore quota / unavailable storage */
    }
  }, [learnedChanges]);

  const canUndo = undoStack.length > 0;
  const canRedo = redoStack.length > 0;

  /** Current library state as a fresh snapshot reference. */
  const snapshot = useCallback(
    (): HistorySnapshot => ({
      programs: programsRef.current,
      combis: combisRef.current,
      global: globalRef.current,
    }),
    [],
  );

  /** Append a snapshot to a stack, trimming to HISTORY_LIMIT from the front. */
  const cap = (stack: HistorySnapshot[], snap: HistorySnapshot): HistorySnapshot[] => {
    const next = [...stack, snap];
    return next.length > HISTORY_LIMIT ? next.slice(next.length - HISTORY_LIMIT) : next;
  };

  /**
   * Snapshot the current library state onto the undo stack and clear redo.
   * Call this immediately before any mutating action (edit or librarian op).
   */
  const pushHistory = useCallback(() => {
    setUndoStack((prev) => cap(prev, snapshot()));
    setRedoStack([]);
  }, [snapshot]);

  /** Debounce timers for live PARAM_CHANGE sends, keyed by param id. */
  const sendTimers = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());

  const outputOpen = outIdx !== null && ports.available;
  const hasLibrary = programs.length + combis.length + dumps.length > 0;
  const canExport = programs.length + combis.length > 0;

  const pushLog = useCallback((dir: LogLine['dir'], text: string) => {
    setLog((l) => [{ id: ++logId, dir, text }, ...l].slice(0, 500));
  }, []);

  const mergeDumps = useCallback(
    (incoming: SysExDump[]) => {
      for (const d of incoming) {
        const patches = markSource(d.patches, d.source ?? 'device');
        if (d.kind === 'program' && patches.length) setPrograms(patches);
        if (d.kind === 'combination' && patches.length) setCombis(patches);
      }
      setDumps((prev) => {
        const next = prev.slice();
        for (const dump of incoming) {
          const key = `${dump.source ?? 'device'}:${dump.func}`;
          const idx = next.findIndex((d) => `${d.source ?? 'device'}:${d.func}` === key);
          if (idx >= 0) next[idx] = dump;
          else next.push(dump);
        }
        return next;
      });
    },
    [],
  );

  /** Handle a received ALL_DATA (func 0x50) frame: split into 200 programs + 200 combis. */
  const ingestAllData = useCallback(
    (bytes: Uint8Array, source: string) => {
      try {
        const sections = parseAllData(bytes);
        const progs = markSource(sections.programs, source);
        const combos = markSource(sections.combinations, source);
        setPrograms(progs);
        setCombis(combos);
        // Build the single editable GLOBAL entity. Its raw is the whole global /
        // drum region (GLOBAL_PARAMS offsets are relative to its start), and
        // originalRaw retains the received bytes so diff/revert work like any patch.
        const globalRaw = sections.globalRaw.slice();
        const nameDef = GLOBAL_PARAMS.find((d) => d.id === 'name');
        const decoded = nameDef ? readParam(globalRaw, nameDef) : 'Global';
        const gPatch: Patch = {
          kind: 'global',
          index: 0,
          name: typeof decoded === 'string' && decoded ? decoded : 'Global',
          raw: globalRaw,
          originalRaw: globalRaw.slice(),
          source,
        };
        setGlobalPatch(gPatch);
        setTrailingRaw(sections.trailingRaw.slice());
        setAllDataRaw(bytes.slice());
        pushLog(
          'in',
          `ALL_DATA_DUMP → ${progs.length} programs + ${combos.length} combinations + GLOBAL`,
        );
        setStatus(
          `Received ALL_DATA: ${progs.length} programs + ${combos.length} combinations + global`,
        );
        return true;
      } catch (err) {
        pushLog('error', `ALL_DATA parse failed: ${(err as Error).message}`);
        return false;
      }
    },
    [pushLog],
  );

  /**
   * Close the in-flight MIDI-learn capture: bind the MOST FREQUENT realtime
   * param number seen during the window to the learned id, then clear the
   * learning state. Robust against navigation noise (e.g. the synth also emits
   * 0x41 for cursor moves), since the intended knob dominates the histogram.
   */
  const finishLearn = useCallback(() => {
    const capture = learnCapture.current;
    learnCapture.current = null;
    setLearningId(null);
    if (!capture) return;
    let best: number | null = null;
    let bestCount = 0;
    for (const [param, count] of capture.counts) {
      if (count > bestCount) {
        best = param;
        bestCount = count;
      }
    }
    if (best === null) {
      pushLog('warn', `MIDI-learn for "${capture.id}" captured no PARAM_CHANGE; cancelled.`);
      return;
    }
    setLearnedChanges((prev) => ({ ...prev, [capture.id]: best as number }));
    pushLog(
      'sys',
      `MIDI-learn: bound "${capture.id}" → realtime PARAM_CHANGE #${best} (${bestCount} hit(s)).`,
    );
  }, [pushLog]);

  /**
   * Toggle MIDI-learn for a param def id. Selecting the same id again (or while
   * its capture is open) cancels it; selecting a new id discards any in-flight
   * capture and arms a fresh one (the window opens on the first incoming 0x41).
   */
  const onLearn = useCallback(
    (paramId: string) => {
      const inflight = learnCapture.current;
      if (inflight) {
        clearTimeout(inflight.timer);
        learnCapture.current = null;
      }
      setLearningId((prev) => {
        if (prev === paramId) {
          pushLog('sys', `MIDI-learn cancelled for "${paramId}".`);
          return null;
        }
        pushLog('sys', `MIDI-learn armed for "${paramId}": move the control on the synth.`);
        return paramId;
      });
    },
    [pushLog],
  );

  // Keep a stable ref to finishLearn so the long-lived MIDI subscription's
  // capture timeout always calls the latest implementation.
  const finishLearnRef = useRef(finishLearn);
  finishLearnRef.current = finishLearn;

  const refreshPorts = useCallback(async () => {
    const p = await window.api.listPorts();
    setPorts(p);
    if (!p.available) setStatus('Native MIDI backend unavailable; file librarian still works.');
  }, []);

  useEffect(() => {
    void refreshPorts();
  }, [refreshPorts]);

  // Live MIDI message subscription (raw incoming bytes).
  useEffect(() => {
    const offMidi = window.api.onMidiMessage((msg) => {
      const bytes = asBytes(msg.bytes);
      const frame = parseFrame(bytes);
      if (frame) {
        if (frame.func === Func.DATA_LOAD_COMPLETED) {
          pushLog('sys', 'N364 acknowledged data load (ACK).');
        } else if (frame.func === Func.DATA_LOAD_ERROR) {
          pushLog('error', 'N364 reported a data load error (NAK).');
        } else if (frame.func === Func.ALL_DATA_DUMP) {
          ingestAllData(bytes, 'device');
        } else if (frame.func === Func.PARAM_CHANGE) {
          // Realtime single-parameter change from the synth: 14-bit LE number.
          const param = (bytes[5] ?? 0) | ((bytes[6] ?? 0) << 7);
          const learning = learningIdRef.current;
          if (learning) {
            const open = learnCapture.current;
            if (open && open.id === learning) {
              // Already capturing for this id: tally into the histogram.
              open.counts.set(param, (open.counts.get(param) ?? 0) + 1);
            } else {
              // First 0x41 since arming: open the window and start the timer.
              if (open) clearTimeout(open.timer);
              const counts = new Map<number, number>([[param, 1]]);
              const timer = setTimeout(() => finishLearnRef.current(), LEARN_WINDOW_MS);
              learnCapture.current = { id: learning, counts, timer };
            }
          } else {
            pushLog('in', `PARAM_CHANGE #${param} (realtime)`);
          }
        } else {
          pushLog('in', `${funcLabel(frame.func)} (${bytes.length} bytes)`);
          const parsed = parseSyx(bytes, 'device');
          if (parsed.length) {
            mergeDumps(parsed);
            setStatus(`Received ${funcLabel(frame.func)} from device`);
          }
        }
      } else if (bytes[0] === 0xf0) {
        pushLog('warn', `Non-N364 SysEx (${bytes.length} bytes)`);
      }
    });
    const offProgress = window.api.onSendProgress((msg) => {
      pushLog(msg.ok ? 'out' : 'error', `Queue ${msg.index + 1}/${msg.total}: ${msg.label ?? 'SysEx'}`);
    });
    return () => {
      offMidi();
      offProgress();
    };
  }, [pushLog, mergeDumps, ingestAllData]);

  // Assembled-dump subscription (main process reassembles large SysEx for us).
  useEffect(() => {
    if (typeof window.api.onDump !== 'function') return;
    const offDump = window.api.onDump((msg: ReceivedDump) => {
      const bytes = asBytes(msg.bytes);
      const source = msg.source ?? 'device';
      if (msg.func === Func.ALL_DATA_DUMP) {
        ingestAllData(bytes, source);
        return;
      }
      const parsed = parseSyx(bytes, source);
      if (parsed.length) {
        mergeDumps(parsed);
        setStatus(`Received ${funcLabel(msg.func)} from device`);
      }
    });
    return () => offDump();
  }, [mergeDumps, ingestAllData]);

  const openIn = useCallback(
    async (idx: number) => {
      const ok = await window.api.openInput(idx);
      setInIdx(ok ? idx : null);
      setListening(ok);
      if (ok) {
        setStatus(`Listening on ${ports.inputs[idx]?.name ?? idx}`);
        pushLog('sys', `Opened input: ${ports.inputs[idx]?.name ?? idx}`);
      }
    },
    [ports, pushLog],
  );

  const openOut = useCallback(
    async (idx: number) => {
      const ok = await window.api.openOutput(idx);
      setOutIdx(ok ? idx : null);
      if (ok) pushLog('sys', `Opened output: ${ports.outputs[idx]?.name ?? idx}`);
    },
    [ports, pushLog],
  );

  const loadFiles = useCallback(async () => {
    const files = await window.api.openSyxFiles();
    if (!files.length) return;
    const parsed = files.flatMap(parseOpenedFile);
    mergeDumps(parsed);
    for (const file of files) pushLog('sys', `Loaded ${file.name}`);
    if (parsed.length === 0) pushLog('warn', 'No N364 SysEx messages found in the selected file(s).');
    setStatus(`Loaded ${files.length} file(s), ${parsed.length} dump(s)`);
  }, [mergeDumps, pushLog]);

  const selectedPatch = useMemo<Patch | null>(() => {
    if (!selection) return null;
    if (selection.list === 'global') return globalPatch;
    const list = selection.list === 'programs' ? programs : combis;
    return list[selection.index] ?? null;
  }, [selection, programs, combis, globalPatch]);

  const bankMessages = useCallback(() => {
    const messages: Uint8Array[] = [];
    if (programs.length) messages.push(buildBankDump('programs', programs));
    if (combis.length) messages.push(buildBankDump('combinations', combis));
    for (const dump of dumps) {
      if (dump.kind !== 'program' && dump.kind !== 'combination') messages.push(dump.message);
    }
    return messages;
  }, [programs, combis, dumps]);

  /** Run export self-verify: re-parse produced bytes and compare patch counts. */
  const selfVerifySyx = useCallback(
    (bytes: Uint8Array, label: string) => {
      if (programs.length) {
        const r = verifyExportRoundTrip('programs', programs);
        pushLog(r.ok ? 'sys' : 'error', `Self-verify (${label}) programs: ${r.ok ? 'PASS' : 'FAIL'} — ${r.message}`);
      }
      if (combis.length) {
        const r = verifyExportRoundTrip('combinations', combis);
        pushLog(r.ok ? 'sys' : 'error', `Self-verify (${label}) combis: ${r.ok ? 'PASS' : 'FAIL'} — ${r.message}`);
      }
      // Whole-file sanity: re-parse and confirm patch totals survived serialize.
      const reparsed = parseSyx(bytes, 'verify');
      const prog = reparsed.find((d) => d.kind === 'program')?.patches.length ?? 0;
      const comb = reparsed.find((d) => d.kind === 'combination')?.patches.length ?? 0;
      const ok = prog === programs.length && comb === combis.length;
      pushLog(
        ok ? 'sys' : 'error',
        `Self-verify (${label}) file: ${ok ? 'PASS' : 'FAIL'} — re-parsed ${prog}/${programs.length} programs, ${comb}/${combis.length} combis`,
      );
    },
    [programs, combis, pushLog],
  );

  const exportLibrary = useCallback(async () => {
    const messages = bankMessages();
    if (!messages.length) {
      setStatus('Nothing to export');
      return;
    }
    const bytes = serializeSyx(messages);
    const path = await window.api.saveSyxFile(Array.from(bytes), 'n364-library.syx');
    if (path) {
      pushLog('sys', `Saved ${path}`);
      setStatus(`Saved ${path}`);
      selfVerifySyx(bytes, 'library .syx');
    }
  }, [bankMessages, pushLog, selfVerifySyx]);

  const exportSelected = useCallback(async () => {
    if (!selection || !selectedPatch) {
      setStatus('Select a patch first');
      return;
    }
    if (selection.list === 'global') {
      // GLOBAL is not a standalone bank dump; it ships inside All-Data.
      setStatus('Use Export All-Data to save GLOBAL settings');
      return;
    }
    const kind: BankKind = selection.list;
    const msg = buildBankDump(kind, [selectedPatch]);
    const path = await window.api.saveSyxFile(
      Array.from(msg),
      `${selectedPatch.name || selectedPatch.kind}.syx`,
    );
    if (path) {
      pushLog('sys', `Saved selected patch to ${path}`);
      setStatus(`Saved ${path}`);
      const r = verifyExportRoundTrip(kind, [selectedPatch]);
      pushLog(r.ok ? 'sys' : 'error', `Self-verify (selected): ${r.ok ? 'PASS' : 'FAIL'} — ${r.message}`);
    }
  }, [selection, selectedPatch, pushLog]);

  const exportPcg = useCallback(async () => {
    if (typeof window.api.exportPcgFile !== 'function') {
      pushLog('warn', 'PCG export is not available in this build.');
      setStatus('PCG export unavailable');
      return;
    }
    if (!canExport) {
      setStatus('Nothing to export');
      return;
    }
    const bytes = buildPcg({ programs, combinations: combis });
    const path = await window.api.exportPcgFile(Array.from(bytes), 'n364-library.pcg');
    if (path) {
      pushLog('sys', `Saved ${path}`);
      setStatus(`Saved ${path}`);
      // Self-verify: re-parse the produced .PCG and compare patch counts.
      const reparsed = parsePcg(bytes, 'verify');
      const prog = reparsed.find((d) => d.kind === 'program')?.patches.length ?? 0;
      const comb = reparsed.find((d) => d.kind === 'combination')?.patches.length ?? 0;
      const ok = prog === programs.length && comb === combis.length;
      pushLog(
        ok ? 'sys' : 'error',
        `Self-verify (.PCG): ${ok ? 'PASS' : 'FAIL'} — re-parsed ${prog}/${programs.length} programs, ${comb}/${combis.length} combis`,
      );
    }
  }, [canExport, programs, combis, pushLog]);

  /**
   * Reassemble a complete ALL_DATA (0x50) frame from the CURRENT (edited) global,
   * combination and program state via the core (fixture-verified) buildAllData.
   * The global region comes from the editable GLOBAL patch so its edits are
   * included. Returns null when no ALL_DATA dump has been received yet.
   */
  const composeAllData = useCallback((): Uint8Array | null => {
    if (!globalPatch || !trailingRaw) return null;
    return buildAllData({
      globalRaw: globalPatch.raw,
      combinations: combis,
      programs,
      trailingRaw,
    });
  }, [globalPatch, trailingRaw, combis, programs]);

  /** Re-parse a freshly composed All-Data frame and log whether it round-trips. */
  const verifyAllData = useCallback(
    (frame: Uint8Array, label: string) => {
      try {
        const sections = parseAllData(frame);
        const ok =
          sections.programs.length === programs.length &&
          sections.combinations.length === combis.length;
        pushLog(
          ok ? 'sys' : 'warn',
          `Self-verify (${label}): re-parsed ${sections.programs.length} programs + ${sections.combinations.length} combinations + global`,
        );
      } catch (err) {
        pushLog('error', `Self-verify (${label}) failed: ${(err as Error).message}`);
      }
    },
    [programs.length, combis.length, pushLog],
  );

  const exportAllData = useCallback(async () => {
    const frame = composeAllData();
    if (!frame) {
      setStatus('No All-Data dump to export');
      return;
    }
    const path = await window.api.saveSyxFile(Array.from(frame), 'n364-alldata.syx');
    if (path) {
      pushLog('sys', `Saved ${path}`);
      setStatus(`Saved ${path}`);
      verifyAllData(frame, 'All-Data .syx');
    }
  }, [composeAllData, verifyAllData, pushLog]);

  /** Send the reassembled All-Data (0x50) dump (global + program + combi edits) to the device. */
  const sendAllData = useCallback(async () => {
    if (!ports.available || outIdx === null) {
      setStatus('Open an output port first');
      return;
    }
    const frame = composeAllData();
    if (!frame) {
      setStatus('No All-Data dump to send');
      return;
    }
    // Self-verify before transmitting so a malformed reassembly is caught locally.
    verifyAllData(frame, 'All-Data send');
    setIsSending(true);
    const ok = await window.api.sendQueue([
      { bytes: Array.from(frame), label: funcLabel(Func.ALL_DATA_DUMP), delayMs: 160 },
    ]);
    setIsSending(false);
    setStatus(ok ? 'Sent All-Data dump to device' : 'Send failed');
  }, [composeAllData, verifyAllData, ports.available, outIdx]);

  const sendAll = useCallback(async () => {
    if (!ports.available || outIdx === null) {
      setStatus('Open an output port first');
      return;
    }
    const messages = bankMessages();
    if (!messages.length) {
      setStatus('Nothing to send');
      return;
    }
    setIsSending(true);
    const ok = await window.api.sendQueue(
      messages.map((message) => ({
        bytes: Array.from(message),
        label: funcLabel(parseFrame(message)?.func ?? 0),
        delayMs: 160,
      })),
    );
    setIsSending(false);
    setStatus(ok ? `Sent ${messages.length} dump(s) to device` : 'Send failed');
  }, [bankMessages, outIdx, ports.available]);

  /**
   * Debounced live PARAM_CHANGE send. `number` is the effective realtime param
   * number: a def's static `change`, or its in-app learned number when unmapped.
   */
  const scheduleLiveSend = useCallback(
    (def: ParamDef, number: number, value: number) => {
      const timers = sendTimers.current;
      const existing = timers.get(def.id);
      if (existing) clearTimeout(existing);
      const handle = setTimeout(() => {
        timers.delete(def.id);
        const bytes = Array.from(buildParamChange(number, value));
        const apiSend =
          typeof window.api.paramChange === 'function'
            ? window.api.paramChange({ bytes, label: `PARAM_CHANGE #${number}` })
            : window.api.send(bytes);
        void Promise.resolve(apiSend).then((ok) => {
          pushLog(ok ? 'out' : 'warn', `PARAM_CHANGE ${def.label} (#${number}) = ${value}`);
        });
      }, 80);
      timers.set(def.id, handle);
    },
    [pushLog],
  );

  // For live edit to be ACCEPTED (not rejected with FORMAT_ERROR), the synth must
  // be in the matching edit mode: Program params need PROGRAM_EDIT, combi params
  // COMBINATION_EDIT. Nudge the device into the right mode whenever live edit is
  // on and the selected kind changes.
  const liveKind = selection?.list;
  useEffect(() => {
    if (!liveEnabled || !outputOpen) return;
    const mode =
      liveKind === 'programs' ? Mode.PROGRAM_EDIT : liveKind === 'combinations' ? Mode.COMBINATION_EDIT : null;
    if (mode === null) return;
    void window.api.send(Array.from(buildModeChange(mode)));
    pushLog('out', `MODE_CHANGE → ${liveKind === 'programs' ? 'Program-Edit' : 'Combi-Edit'} (live edit ready)`);
  }, [liveEnabled, outputOpen, liveKind, pushLog]);

  // Flush any pending live-send timers (and any in-flight learn window) on unmount.
  useEffect(() => {
    const timers = sendTimers.current;
    return () => {
      timers.forEach((handle) => clearTimeout(handle));
      timers.clear();
      if (learnCapture.current) {
        clearTimeout(learnCapture.current.timer);
        learnCapture.current = null;
      }
    };
  }, []);

  const updatePatch = useCallback(
    (def: ParamDef, value: ParamValue) => {
      if (!selection || !selectedPatch) return;
      pushHistory();
      const raw = writeParam(selectedPatch.raw, def, value);
      const name = def.type === 'name' ? String(value) : selectedPatch.name;
      const updated = updatePatchRaw(selectedPatch, raw, name);
      // The GLOBAL entity lives in its own state and has no slot list / live map.
      if (selection.list === 'global') {
        setGlobalPatch(updated);
        return;
      }
      const setter = selection.list === 'programs' ? setPrograms : setCombis;
      setter((prev) => prev.map((patch, index) => (index === selection.index ? updated : patch)));
      // Send realtime PARAM_CHANGE when live is on, output is open, value is
      // numeric, and we have a realtime number for this param: either its static
      // hardware map (def.change) or the user's in-app learned number.
      const number = def.change ?? learnedChanges[def.id];
      if (liveEnabled && number !== undefined && typeof value === 'number' && outputOpen) {
        scheduleLiveSend(def, number, value);
      }
    },
    [learnedChanges, liveEnabled, outputOpen, pushHistory, scheduleLiveSend, selectedPatch, selection],
  );

  const renameSelection = useCallback(
    (s: Selection, name: string) => {
      if (!s || s.list === 'global') return;
      pushHistory();
      const setter = s.list === 'programs' ? setPrograms : setCombis;
      setter((prev) => prev.map((patch, index) => (index === s.index ? renamePatch(patch, name) : patch)));
    },
    [pushHistory],
  );

  const duplicateSelection = useCallback(
    (s: Selection) => {
      if (!s || s.list === 'global') return;
      pushHistory();
      if (s.list === 'programs') setPrograms((prev) => duplicatePatch(prev, s.index));
      else setCombis((prev) => duplicatePatch(prev, s.index));
    },
    [pushHistory],
  );

  const removeSelection = useCallback(
    (s: Selection) => {
      if (!s || s.list === 'global') return;
      pushHistory();
      if (s.list === 'programs') setPrograms((prev) => removePatch(prev, s.index));
      else setCombis((prev) => removePatch(prev, s.index));
      setSelection(null);
    },
    [pushHistory],
  );

  const moveSelection = useCallback(
    (s: Selection, direction: -1 | 1) => {
      if (!s || s.list === 'global') return;
      const length = s.list === 'programs' ? programs.length : combis.length;
      const target = s.index + direction;
      if (target < 0 || target >= length) return;
      pushHistory();
      if (s.list === 'programs') setPrograms((prev) => movePatch(prev, s.index, target));
      else setCombis((prev) => movePatch(prev, s.index, target));
      setSelection({ list: s.list, index: target });
    },
    [programs.length, combis.length, pushHistory],
  );

  /** Copy the selected patch into the mirror slot of the other bank half. */
  const copyToOtherBank = useCallback(
    (s: Selection) => {
      if (!s || s.list === 'global') return;
      const list = s.list === 'programs' ? programs : combis;
      const source = list[s.index];
      if (!source) return;
      const target = mirrorIndex(s.index);
      if (target >= list.length) {
        pushLog('warn', `Cannot copy to slot ${target + 1}: target bank half not loaded.`);
        return;
      }
      pushHistory();
      const setter = s.list === 'programs' ? setPrograms : setCombis;
      setter((prev) => {
        if (target >= prev.length) {
          pushLog('warn', `Cannot copy to slot ${target + 1}: target bank half not loaded.`);
          return prev;
        }
        const copy: Patch = {
          ...source,
          index: target,
          raw: source.raw.slice(),
          originalRaw: prev[target]?.originalRaw?.slice() ?? prev[target]?.raw.slice(),
          dirty: true,
        };
        return prev.map((patch, index) => (index === target ? copy : patch));
      });
      pushLog('sys', `Copied "${source.name}" → slot ${target + 1} (${target < 100 ? 'bank A' : 'bank B'})`);
    },
    [programs, combis, pushHistory, pushLog],
  );

  /** Restore a patch's raw bytes from originalRaw and clear its dirty flag. */
  const revertSelection = useCallback(
    (s: Selection) => {
      if (!s) return;
      // GLOBAL lives in its own state; revert it from originalRaw directly.
      if (s.list === 'global') {
        pushHistory();
        setGlobalPatch((prev) => {
          if (!prev?.originalRaw) return prev;
          const raw = prev.originalRaw.slice();
          const nameDef = GLOBAL_PARAMS.find((d) => d.id === 'name');
          const decoded = nameDef ? readParam(raw, nameDef) : prev.name;
          const name = typeof decoded === 'string' && decoded ? decoded : prev.name;
          return { ...prev, raw, name, dirty: false };
        });
        pushLog('sys', 'Reverted GLOBAL to its received state.');
        return;
      }
      pushHistory();
      const setter = s.list === 'programs' ? setPrograms : setCombis;
      setter((prev) =>
        prev.map((patch, index) => {
          if (index !== s.index) return patch;
          if (!patch.originalRaw) return patch;
          const raw = patch.originalRaw.slice();
          // Re-derive the name from the restored bytes via the name param.
          const defs = s.list === 'programs' ? PROGRAM_PARAMS : COMBI_PARAMS;
          const nameDef = defs.find((d) => d.id === 'name');
          const decoded = nameDef ? readParam(raw, nameDef) : patch.name;
          const name = typeof decoded === 'string' ? decoded : patch.name;
          return { ...patch, raw, name, dirty: false };
        }),
      );
      pushLog('sys', 'Reverted patch to its received/loaded state.');
    },
    [pushHistory, pushLog],
  );

  /** Insert a freshly initialised Program after the selection (or at the end) and select it. */
  const newProgram = useCallback(() => {
    pushHistory();
    setPrograms((prev) => {
      const at = selection?.list === 'programs' ? selection.index + 1 : prev.length;
      const next = [...prev.slice(0, at), initProgram(), ...prev.slice(at)].map((patch, index) => ({
        ...patch,
        index,
      }));
      setSelection({ list: 'programs', index: at });
      return next;
    });
    pushLog('sys', 'Inserted a new initialised Program.');
  }, [selection, pushHistory, pushLog]);

  /** Insert a freshly initialised Combination after the selection (or at the end) and select it. */
  const newCombi = useCallback(() => {
    pushHistory();
    setCombis((prev) => {
      const at = selection?.list === 'combinations' ? selection.index + 1 : prev.length;
      const next = [...prev.slice(0, at), initCombi(), ...prev.slice(at)].map((patch, index) => ({
        ...patch,
        index,
      }));
      setSelection({ list: 'combinations', index: at });
      return next;
    });
    pushLog('sys', 'Inserted a new initialised Combination.');
  }, [selection, pushHistory, pushLog]);

  /** Replace the selected patch with a randomised version (keeps its index/name). */
  const randomizeSelection = useCallback(() => {
    if (!selection || selection.list === 'global' || !selectedPatch) {
      setStatus('Select a program or combination to randomize');
      return;
    }
    pushHistory();
    const randomized = randomizePatch(selectedPatch);
    // Keep its slot index and name; only the raw param bytes change.
    const updated: Patch = { ...randomized, index: selectedPatch.index, name: selectedPatch.name };
    const setter = selection.list === 'programs' ? setPrograms : setCombis;
    setter((prev) => prev.map((patch, index) => (index === selection.index ? updated : patch)));
    pushLog('sys', `Randomized "${selectedPatch.name}".`);
  }, [selection, selectedPatch, pushHistory, pushLog]);

  /** Export the library's patch names as a CSV file. */
  const exportNameListCsv = useCallback(async () => {
    if (!canExport) {
      setStatus('Nothing to export');
      return;
    }
    const csv = exportNameList(programs, combis);
    const path = await window.api.saveTextFile?.(csv, 'n364-names.csv');
    if (path) {
      pushLog('sys', `Saved ${path}`);
      setStatus(`Saved ${path}`);
    } else if (typeof window.api.saveTextFile !== 'function') {
      pushLog('warn', 'Name-list export is not available in this build.');
      setStatus('Name-list export unavailable');
    }
  }, [canExport, programs, combis, pushLog]);

  /** Export the current bank messages wrapped in a KORG5 .EXL container. */
  const exportExl = useCallback(async () => {
    const messages = bankMessages();
    if (!messages.length) {
      setStatus('Nothing to export');
      return;
    }
    const exl = buildExl(serializeSyx(messages));
    const path = await window.api.saveBytesFile?.(Array.from(exl), 'n364-library.exl', ['exl', 'pcg']);
    if (path) {
      pushLog('sys', `Saved ${path}`);
      setStatus(`Saved ${path}`);
    } else if (typeof window.api.saveBytesFile !== 'function') {
      pushLog('warn', '.EXL export is not available in this build.');
      setStatus('.EXL export unavailable');
    }
  }, [bankMessages, pushLog]);

  /** Drag-and-drop reorder within a bank list; re-selects the moved patch. */
  const reorderPatch = useCallback(
    ({ list, from, to }: Reorder) => {
      if (from === to) return;
      pushHistory();
      const setter = list === 'programs' ? setPrograms : setCombis;
      setter((prev) => movePatch(prev, from, to));
      setSelection({ list, index: to });
    },
    [pushHistory],
  );

  /** Restore the previous snapshot, pushing the current state onto redo. */
  const onUndo = useCallback(() => {
    const undo = undoRef.current;
    if (undo.length === 0) return;
    const snap = undo[undo.length - 1];
    setRedoStack((prev) => cap(prev, snapshot()));
    setUndoStack(undo.slice(0, -1));
    setPrograms(snap.programs);
    setCombis(snap.combis);
    setGlobalPatch(snap.global);
  }, [snapshot]);

  /** Re-apply the most recently undone snapshot, pushing current onto undo. */
  const onRedo = useCallback(() => {
    const redo = redoRef.current;
    if (redo.length === 0) return;
    const snap = redo[redo.length - 1];
    setUndoStack((prev) => cap(prev, snapshot()));
    setRedoStack(redo.slice(0, -1));
    setPrograms(snap.programs);
    setCombis(snap.combis);
    setGlobalPatch(snap.global);
  }, [snapshot]);

  // Keyboard: Ctrl/Cmd+Z = undo, Shift+Ctrl/Cmd+Z (or Ctrl/Cmd+Y) = redo.
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      const mod = e.metaKey || e.ctrlKey;
      if (!mod) return;
      // Let native text undo/redo win while editing a field.
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target?.isContentEditable) {
        return;
      }
      const key = e.key.toLowerCase();
      if (key === 'z') {
        e.preventDefault();
        if (e.shiftKey) onRedo();
        else onUndo();
      } else if (key === 'y') {
        e.preventDefault();
        onRedo();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onUndo, onRedo]);

  const dirtyCount = useMemo(
    () =>
      [...programs, ...combis].filter((patch) => patch.dirty).length +
      (globalPatch?.dirty ? 1 : 0),
    [programs, combis, globalPatch],
  );

  // Per-bank diff against the received/loaded baseline (originalRaw).
  const programDiff = useMemo<BankDiffSummary>(
    () => summarizeBank(programs, 'programs'),
    [programs],
  );
  const combiDiff = useMemo<BankDiffSummary>(
    () => summarizeBank(combis, 'combinations'),
    [combis],
  );

  // Names of all programs, for the combination timbre Program dropdown.
  const programNames = useMemo(() => programs.map((p) => p.name), [programs]);

  const confidenceStats = useMemo(() => {
    const defs =
      selection?.list === 'combinations'
        ? 'Combination map'
        : selection?.list === 'global'
          ? 'Global map'
          : 'Program map';
    return `${defs} · ${dirtyCount} edited patch(es)`;
  }, [selection, dirtyCount]);

  return (
    <div className="app">
      <DeviceBar
        ports={ports}
        inIdx={inIdx}
        outIdx={outIdx}
        isSending={isSending}
        hasLibrary={hasLibrary}
        canExport={canExport}
        canExportAllData={allDataRaw !== null}
        listening={listening}
        liveEnabled={liveEnabled}
        liveMappedCount={LIVE_MAPPED_COUNT}
        onSelectIn={openIn}
        onSelectOut={openOut}
        onRefresh={refreshPorts}
        onLoadFile={loadFiles}
        onExport={exportLibrary}
        onExportSelected={exportSelected}
        onExportPcg={exportPcg}
        onExportAllData={exportAllData}
        onSendAllData={sendAllData}
        onExportNames={exportNameListCsv}
        onExportExl={exportExl}
        onNewProgram={newProgram}
        onNewCombi={newCombi}
        onRandomize={randomizeSelection}
        hasSelection={selection !== null}
        onToggleLive={setLiveEnabled}
        onSend={sendAll}
      />
      <main className="main">
        <LibraryView
          programs={programs}
          combinations={combis}
          globalPatch={globalPatch}
          selection={selection}
          onSelect={setSelection}
          onDuplicate={duplicateSelection}
          onRemove={removeSelection}
          onMove={moveSelection}
          onRename={renameSelection}
          onCopyToOtherBank={copyToOtherBank}
          onRevert={revertSelection}
          onReorder={reorderPatch}
          programDiff={programDiff}
          combiDiff={combiDiff}
        />
        <ProgramEditor
          patch={selectedPatch}
          kind={selection?.list ?? 'programs'}
          onEdit={updatePatch}
          liveEnabled={liveEnabled}
          outputOpen={outputOpen}
          programNames={programNames}
          onUndo={onUndo}
          onRedo={onRedo}
          canUndo={canUndo}
          canRedo={canRedo}
          learnedChanges={learnedChanges}
          learningId={learningId}
          onLearn={onLearn}
        />
        <SysExMonitor
          log={log}
          dumps={dumps}
          onClear={() => setLog([])}
          programDiff={programDiff}
          combiDiff={combiDiff}
        />
      </main>
      <footer className="status">
        <span>{status}</span>
        <span>{confidenceStats}</span>
      </footer>
    </div>
  );
}
