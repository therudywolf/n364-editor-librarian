import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { PointerEvent as ReactPointerEvent } from 'react';
import type { Patch } from '../../shared/korg/model';
import { COMBI_PARAMS, PROGRAM_PARAMS } from '../../shared/korg/paramMap';
import { GLOBAL_PARAMS } from '../../shared/korg/globalMap';
import type { ParamDef } from '../../shared/korg/paramMap';
import { effectParamDefs } from '../../shared/korg/effects';
import { formatParamValue, groupParams, readParam, tabsForParams } from '../../shared/korg/paramValue';
import type { ParamValue } from '../../shared/korg/paramValue';
import { EnvelopeEditor } from './EnvelopeEditor';
import type { EnvStage } from './EnvelopeEditor';

interface Props {
  patch: Patch | null;
  kind: 'programs' | 'combinations' | 'global';
  onEdit: (def: ParamDef, value: ParamValue) => void;
  liveEnabled: boolean;
  outputOpen: boolean;
  programNames?: string[];
  onUndo?: () => void;
  onRedo?: () => void;
  canUndo?: boolean;
  canRedo?: boolean;
  /**
   * Realtime PARAM_CHANGE numbers learned in-app, keyed by ParamDef.id. Takes
   * precedence over a def's static `change` for display purposes (the user just
   * mapped it live), but both surface a "live #N" badge.
   */
  learnedChanges?: Record<string, number>;
  /** The def id currently waiting to capture a realtime number, or null. */
  learningId?: string | null;
  /** Begin/cancel learning the realtime number for a given def id. */
  onLearn?: (paramId: string) => void;
}

const LOCK_TITLE = 'Unverified parameter (todo) — editing disabled until hardware-confirmed';

/** A control is locked (non-editable) if the def is read-only or still 'todo'. */
function isLocked(def: ParamDef): boolean {
  return def.readOnly === true || def.confidence === 'todo';
}

/** Find a def by exact id (cheap path for known ids). */
function byId(defs: ParamDef[], id: string): ParamDef | undefined {
  return defs.find((d) => d.id === id);
}

/** True for a combination timbre's Program selector (t{n}_program). */
function isTimbreProgram(def: ParamDef): boolean {
  return /^t\d+_program$/.test(def.id);
}

/**
 * Find a def whose label contains EVERY needle (case-insensitive). Used to
 * resolve visual-rack params from the live paramMap by meaning, not by stale id.
 * Returns undefined when nothing matches so the caller can hide gracefully.
 */
function findByLabel(defs: ParamDef[], ...needles: string[]): ParamDef | undefined {
  const lowered = needles.map((n) => n.toLowerCase());
  return defs.find((d) => {
    const label = d.label.toLowerCase();
    return lowered.every((n) => label.includes(n));
  });
}

/** Read a def's value as a number (0 fallback for non-numeric). */
function numValue(raw: Uint8Array, def: ParamDef | undefined): number {
  if (!def) return 0;
  const v = readParam(raw, def);
  return typeof v === 'number' ? v : 0;
}

/**
 * For the Effects tab, replace each slot's generic 8-byte `effectN_params` def
 * with the per-effect-type controls (from effects.ts) for the slot's CURRENTLY
 * selected effect type. The type byte and base offset are read from the live
 * paramMap defs (effectN_type / effectN_params), so changing the type dropdown
 * re-derives these on the next render. type=0 (No Effect) yields no controls.
 *
 * Returns a NEW grouped map; non-Effects tabs are returned unchanged.
 */
function expandEffectGroups(
  groups: Map<string, ParamDef[]>,
  defs: ParamDef[],
  raw: Uint8Array,
): Map<string, ParamDef[]> {
  let touched = false;
  const next = new Map<string, ParamDef[]>();
  for (const [group, params] of groups.entries()) {
    const expanded: ParamDef[] = [];
    for (const def of params) {
      const slot = def.id === 'effect1_params' ? 1 : def.id === 'effect2_params' ? 2 : 0;
      if (slot === 0) {
        expanded.push(def);
        continue;
      }
      touched = true;
      const typeDef = byId(defs, `effect${slot}_type`);
      const type = typeDef ? numValue(raw, typeDef) : 0;
      // baseOffset = the slot's union base from the existing paramMap def.
      expanded.push(...effectParamDefs(type, def.offset, def.tab, def.group));
    }
    next.set(group, expanded);
  }
  return touched ? next : groups;
}

/** Build an EnvStage if the def exists; otherwise null (so the EG hides cleanly). */
function stage(
  raw: Uint8Array,
  def: ParamDef | undefined,
  axis: 'time' | 'level',
): EnvStage | null {
  if (!def) return null;
  return { def, value: numValue(raw, def), axis };
}

export function ProgramEditor(props: Props): JSX.Element {
  const {
    patch,
    liveEnabled,
    outputOpen,
    programNames,
    onUndo,
    onRedo,
    canUndo,
    canRedo,
    learnedChanges,
    learningId,
    onLearn,
  } = props;
  const defs =
    props.kind === 'programs'
      ? PROGRAM_PARAMS
      : props.kind === 'combinations'
        ? COMBI_PARAMS
        : GLOBAL_PARAMS;
  const tabs = useMemo(() => tabsForParams(defs), [defs]);
  const [activeTab, setActiveTab] = useState(tabs[0] ?? 'General');

  // Honest live count: only defs with a real PARAM_CHANGE number are hardware-mapped.
  const liveMapped = useMemo(() => defs.filter((d) => d.change !== undefined).length, [defs]);
  const liveActive = liveEnabled && outputOpen;

  useEffect(() => {
    if (!tabs.includes(activeTab)) setActiveTab(tabs[0] ?? 'General');
  }, [activeTab, tabs]);

  if (!patch) {
    return (
      <section className="editor empty-state">
        <div>
          <h2>Select a patch</h2>
          <p>Load a SysEx bank or receive a dump from the N364 to start editing.</p>
        </div>
      </section>
    );
  }

  const groups = expandEffectGroups(groupParams(defs, activeTab), defs, patch.raw);

  // 0-based bank/slot label matching the library (A00-A99 / B00-B99). The single
  // GLOBAL entity has no bank/slot, so it just reads "GLOBAL".
  const bank = patch.index < 100 ? 'A' : 'B';
  const slot = String(patch.index % 100).padStart(2, '0');
  const slotLabel =
    props.kind === 'global'
      ? 'GLOBAL'
      : `${props.kind === 'programs' ? 'PROGRAM' : 'COMBINATION'} ${bank}${slot}`;

  return (
    <section className="editor">
      <div className="editor-title">
        <div>
          <span className="eyebrow">{slotLabel}</span>
          <h2>{patch.name || '(unnamed)'}</h2>
        </div>
        <div className="editor-flags">
          {(onUndo || onRedo) && (
            <span className="editor-history">
              <button
                type="button"
                className="history-btn"
                onClick={onUndo}
                disabled={!canUndo}
                title="Undo"
                aria-label="Undo"
              >
                ↶ Undo
              </button>
              <button
                type="button"
                className="history-btn"
                onClick={onRedo}
                disabled={!canRedo}
                title="Redo"
                aria-label="Redo"
              >
                ↷ Redo
              </button>
            </span>
          )}
          {patch.dirty && <span className="pill dirty">Edited</span>}
          <span
            className={`pill live ${liveActive ? 'live-active' : 'live-inactive'}`}
            title={
              liveMapped === 0
                ? 'No parameters are hardware-mapped for realtime SysEx yet — edits update the local patch only.'
                : `${liveMapped} parameter(s) can be sent live via Parameter Change.`
            }
          >
            Live: {liveMapped} param{liveMapped === 1 ? '' : 's'} hardware-mapped
            {liveActive ? ' · on' : ' · off'}
          </span>
          <span className="pill">Raw {patch.raw.length} bytes</span>
        </div>
      </div>

      <nav className="segmented" aria-label="Editor sections">
        {tabs.map((tab) => (
          <button
            key={tab}
            className={tab === activeTab ? 'active' : ''}
            onClick={() => setActiveTab(tab)}
          >
            {tab}
          </button>
        ))}
      </nav>

      {props.kind === 'programs' ? (
        <ProgramVisual patch={patch} defs={defs} activeTab={activeTab} onEdit={props.onEdit} />
      ) : props.kind === 'combinations' ? (
        <CombiVisual patch={patch} defs={defs} activeTab={activeTab} />
      ) : null}

      <div className="param-groups">
        {[...groups.entries()].map(([group, params]) => (
          <section className="param-group" key={group}>
            <header>
              <h3>{group}</h3>
              <span>{params.length} controls</span>
            </header>
            <div className="param-grid">
              {params.map((def) => (
                <ParamRow
                  key={`${patch.index}-${def.id}`}
                  def={def}
                  value={readParam(patch.raw, def)}
                  programNames={isTimbreProgram(def) ? programNames : undefined}
                  onEdit={(value) => props.onEdit(def, value)}
                  learnedChange={learnedChanges?.[def.id]}
                  learning={learningId === def.id}
                  onLearn={onLearn}
                />
              ))}
            </div>
          </section>
        ))}
      </div>
    </section>
  );
}

// ---------------------------------------------------------------------------
// Visual rack — values come from the CURRENT paramMap (resolved by label/group).
// Missing defs hide their module instead of inventing numbers.
// ---------------------------------------------------------------------------

function ProgramVisual(props: {
  patch: Patch;
  defs: ParamDef[];
  activeTab: string;
  onEdit: (def: ParamDef, value: ParamValue) => void;
}): JSX.Element {
  const { patch, defs, onEdit } = props;
  const raw = patch.raw;

  // VDA EG (program, OSC1): Attack/Decay time, Sustain level, Release time.
  const vdaStages = [
    stage(raw, findByLabel(defs, 'VDA EG', 'Attack', 'Time') ?? byId(defs, 'osc1_vda_eg_attack_time'), 'time'),
    stage(raw, findByLabel(defs, 'VDA EG', 'Decay', 'Time') ?? byId(defs, 'osc1_vda_eg_decay_time'), 'time'),
    stage(raw, findByLabel(defs, 'VDA EG', 'Sustain', 'Level') ?? byId(defs, 'osc1_vda_eg_sustain_level'), 'level'),
    stage(raw, findByLabel(defs, 'VDA EG', 'Release', 'Time') ?? byId(defs, 'osc1_vda_eg_release_time'), 'time'),
  ].filter((s): s is EnvStage => s !== null);

  // VDF EG (program, OSC1): Attack/Decay time, Sustain level, Release time.
  const vdfStages = [
    stage(raw, findByLabel(defs, 'VDF EG', 'Attack', 'Time') ?? byId(defs, 'osc1_vdf_eg_attack_time'), 'time'),
    stage(raw, findByLabel(defs, 'VDF EG', 'Decay', 'Time') ?? byId(defs, 'osc1_vdf_eg_decay_time'), 'time'),
    stage(raw, findByLabel(defs, 'VDF EG', 'Sustain', 'Level') ?? byId(defs, 'osc1_vdf_eg_sustain_level'), 'level'),
    stage(raw, findByLabel(defs, 'VDF EG', 'Release', 'Time') ?? byId(defs, 'osc1_vdf_eg_release_time'), 'time'),
  ].filter((s): s is EnvStage => s !== null);

  // VDF Cutoff — the only hardware-confirmed editable param. Prefer OSC1.
  const cutoffDef =
    byId(defs, 'osc1_vdf_cutoff') ?? findByLabel(defs, 'VDF Cutoff');

  return (
    <section className="synth-rack" aria-label="Visual editor">
      {cutoffDef && (
        <VisualModule title="FILTER" tone={props.activeTab === 'Filter' ? 'active' : 'teal'}>
          <FilterCutoff
            def={cutoffDef}
            value={numValue(raw, cutoffDef)}
            onEdit={onEdit}
          />
        </VisualModule>
      )}
      {vdfStages.length > 0 && (
        <VisualModule title="VDF EG" tone={props.activeTab === 'Filter' ? 'active' : 'amber'}>
          <EnvelopeEditor
            label="VDF EG"
            stages={vdfStages}
            onEdit={(def, value) => onEdit(def, value)}
          />
        </VisualModule>
      )}
      {vdaStages.length > 0 && (
        <VisualModule title="VDA EG" tone={props.activeTab === 'Amp' ? 'active' : 'purple'}>
          <EnvelopeEditor
            label="VDA EG"
            stages={vdaStages}
            onEdit={(def, value) => onEdit(def, value)}
          />
        </VisualModule>
      )}
    </section>
  );
}

/**
 * Filter response curve with a single DRAGGABLE cutoff marker. Dragging the
 * marker maps X position to the VDF Cutoff def's value (clamped) and calls
 * onEdit live. Cutoff is hardware-confirmed, so it's always editable here.
 */
function FilterCutoff(props: {
  def: ParamDef;
  value: number;
  onEdit: (def: ParamDef, value: ParamValue) => void;
}): JSX.Element {
  const { def, value, onEdit } = props;
  const svgRef = useRef<SVGSVGElement | null>(null);
  const dragging = useRef(false);
  const min = def.min ?? 0;
  const max = def.max ?? 99;

  const VIEW_W = 280;
  const VIEW_H = 120;
  const PAD = 12;
  const frac = max === min ? 0 : (value - min) / (max - min);
  const cx = PAD + frac * (VIEW_W - PAD * 2);
  const cy = 92 - frac * 36;

  const apply = useCallback(
    (clientX: number) => {
      const svg = svgRef.current;
      if (!svg) return;
      const rect = svg.getBoundingClientRect();
      const vbX = ((clientX - rect.left) / rect.width) * VIEW_W;
      const f = Math.max(0, Math.min(1, (vbX - PAD) / (VIEW_W - PAD * 2)));
      const next = Math.max(min, Math.min(max, Math.round(min + f * (max - min))));
      if (next !== value) onEdit(def, next);
    },
    [def, max, min, onEdit, value],
  );

  const onDown = useCallback(
    (e: ReactPointerEvent<SVGCircleElement>) => {
      e.preventDefault();
      dragging.current = true;
      (e.target as Element).setPointerCapture?.(e.pointerId);
      apply(e.clientX);
    },
    [apply],
  );
  const onMove = useCallback(
    (e: ReactPointerEvent<SVGCircleElement>) => {
      if (dragging.current) apply(e.clientX);
    },
    [apply],
  );
  const onUp = useCallback((e: ReactPointerEvent<SVGCircleElement>) => {
    dragging.current = false;
    (e.target as Element).releasePointerCapture?.(e.pointerId);
  }, []);

  // Low-pass-ish curve that bends down around the cutoff x.
  const path = `M ${PAD} 88 C ${cx * 0.5} 88, ${cx - 24} ${cy}, ${cx} ${cy} C ${cx + 18} ${cy + 4}, ${cx + 36} 100, ${VIEW_W - PAD} 100`;

  return (
    <div className="curve-display">
      <svg ref={svgRef} viewBox={`0 0 ${VIEW_W} ${VIEW_H}`} role="img" aria-label="Filter cutoff">
        <path className="eg-grid" d={`M${PAD} 28 H${VIEW_W - PAD} M${PAD} 60 H${VIEW_W - PAD} M${PAD} 92 H${VIEW_W - PAD}`} />
        <path className="curve-line" d={path} fill="none" />
        <circle
          className="cutoff-handle"
          cx={cx}
          cy={cy}
          r={7}
          onPointerDown={onDown}
          onPointerMove={onMove}
          onPointerUp={onUp}
          onPointerCancel={onUp}
          style={{ cursor: 'ew-resize' }}
        >
          <title>{`${def.label}: ${value}`}</title>
        </circle>
      </svg>
      <span>
        {def.label}: {value} <span className={`badge ${def.confidence}`}>{def.confidence}</span>
      </span>
    </div>
  );
}

function CombiVisual(props: { patch: Patch; defs: ParamDef[]; activeTab: string }): JSX.Element {
  const { patch, defs } = props;
  const raw = patch.raw;
  return (
    <section className="synth-rack combi-rack" aria-label="Combination overview">
      {Array.from({ length: 8 }, (_, i) => {
        const n = i + 1;
        const levelDef = findByLabel(defs, `Timbre ${n}`, 'Output Level') ?? byId(defs, `t${n}_level`);
        const panDef = findByLabel(defs, `Timbre ${n}`, 'Pan') ?? byId(defs, `t${n}_pan`);
        const lowDef = findByLabel(defs, `Timbre ${n}`, 'Window Top') ?? byId(defs, `t${n}_key_low`);
        const highDef = findByLabel(defs, `Timbre ${n}`, 'Window Bottom') ?? byId(defs, `t${n}_key_high`);
        const programDef = findByLabel(defs, `Timbre ${n}`, 'Program') ?? byId(defs, `t${n}_program`);
        // Hide the strip entirely if we can't even resolve the level def.
        if (!levelDef) return null;
        return (
          <VisualModule key={n} title={`TIMBRE ${n}`} tone={props.activeTab === 'Timbres' ? 'active' : 'teal'}>
            <TimbreStrip
              program={programDef ? numValue(raw, programDef) : undefined}
              level={numValue(raw, levelDef)}
              pan={panDef ? numValue(raw, panDef) : 64}
              keyLow={lowDef ? numValue(raw, lowDef) : 0}
              keyHigh={highDef ? numValue(raw, highDef) : 127}
            />
          </VisualModule>
        );
      })}
    </section>
  );
}

function VisualModule(props: {
  title: string;
  tone: 'active' | 'teal' | 'blue' | 'amber' | 'purple';
  children: React.ReactNode;
}): JSX.Element {
  return (
    <div className={`visual-module ${props.tone}`}>
      <header>{props.title}</header>
      {props.children}
    </div>
  );
}

function TimbreStrip(props: {
  program?: number;
  level: number;
  pan: number;
  keyLow: number;
  keyHigh: number;
}): JSX.Element {
  const level = Math.max(0, Math.min(99, props.level));
  const pan = Math.max(0, Math.min(127, props.pan));
  const low = Math.max(0, Math.min(127, props.keyLow));
  const high = Math.max(low, Math.min(127, props.keyHigh));
  return (
    <div className="timbre-strip">
      <div className="meter">
        <span style={{ height: `${(level / 99) * 100}%` }} />
      </div>
      <div className="keyrange">
        <span style={{ left: `${(low / 127) * 100}%`, width: `${((high - low) / 127) * 100}%` }} />
      </div>
      <div className="panline">
        <span style={{ left: `${(pan / 127) * 100}%` }} />
      </div>
      <small>
        {props.program !== undefined ? `Prog ${props.program} · ` : ''}Lvl {level}
      </small>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Param grid rows
// ---------------------------------------------------------------------------

/**
 * A control is "Learn"-able when it carries a realtime number — i.e. it's a
 * numeric/enum/bit control (not a name field) that is not locked: a read-only
 * or `todo` control cannot be edited, so there is nothing to learn for it. The realtime PARAM_CHANGE number,
 * if known, is either the in-app learned mapping or the def's static `change`.
 */
function isLearnable(def: ParamDef): boolean {
  return def.type !== 'name' && !isLocked(def);
}

function ParamRow(props: {
  def: ParamDef;
  value: ParamValue;
  onEdit: (value: ParamValue) => void;
  programNames?: string[];
  /** Realtime number learned in-app for this def (overrides def.change for display). */
  learnedChange?: number;
  /** True when this row is the one currently waiting to capture a number. */
  learning?: boolean;
  /** Start/cancel learning the realtime number for this def. */
  onLearn?: (paramId: string) => void;
}): JSX.Element {
  const { def, value, programNames, learnedChange, learning, onLearn } = props;
  const locked = isLocked(def);
  // The realtime PARAM_CHANGE number: a freshly learned mapping wins, else the
  // static map's `change`. undefined => not (yet) live-mappable.
  const liveNumber = learnedChange ?? def.change;
  const learnable = isLearnable(def);
  return (
    <label
      className={`param-row${locked ? ' param-locked' : ''}`}
      title={locked ? LOCK_TITLE : `offset ${def.offset} · ${def.confidence}`}
    >
      <span className="param-label">
        <span>
          {def.label}
          {locked && (
            <span className="lock-icon" aria-label="locked" title={LOCK_TITLE}>
              {' '}
              🔒
            </span>
          )}
          {liveNumber !== undefined && (
            <span
              className="live-badge"
              title={`Realtime-mappable via Parameter Change #${liveNumber}`}
              aria-label={`live parameter ${liveNumber}`}
            >
              {' '}
              live #{liveNumber}
            </span>
          )}
        </span>
        <small>
          {programNames && typeof value === 'number'
            ? (programNames[value] ?? formatParamValue(value, def))
            : formatParamValue(value, def)}
        </small>
      </span>
      <ParamControl
        def={def}
        value={value}
        onEdit={props.onEdit}
        disabled={locked}
        programNames={programNames}
      />
      {learnable && onLearn && (
        <button
          type="button"
          className={`learn-btn${learning ? ' learning' : ''}`}
          onClick={(e) => {
            // The row is a <label>; stop the click from re-focusing the control.
            e.preventDefault();
            e.stopPropagation();
            onLearn(def.id);
          }}
          aria-pressed={learning}
          title={
            learning
              ? 'Waiting — wiggle this control on the synth (click again to cancel)'
              : liveNumber !== undefined
                ? `Re-learn realtime number (currently #${liveNumber})`
                : 'Learn this control’s realtime number — click, then wiggle it on the synth'
          }
        >
          {learning ? 'waiting…' : 'Learn'}
        </button>
      )}
      <span className={`badge ${def.confidence}`}>{def.confidence}</span>
    </label>
  );
}

function ParamControl(props: {
  def: ParamDef;
  value: ParamValue;
  onEdit: (value: ParamValue) => void;
  disabled: boolean;
  programNames?: string[];
}): JSX.Element {
  const { def, value, disabled, programNames } = props;
  const min = def.min ?? (def.type === 'int8' ? -128 : 0);
  const max = def.max ?? (def.size === 1 ? (def.type === 'int8' ? 127 : 255) : 65535);

  // Combination timbre Program: dropdown of program names (index -> name) when
  // a name list is supplied; otherwise fall through to the numeric control.
  if (programNames && programNames.length > 0) {
    const current = typeof value === 'number' ? value : 0;
    return (
      <select
        value={current}
        disabled={disabled}
        onChange={(e) => props.onEdit(Number(e.target.value))}
      >
        {programNames.map((nm, index) => (
          <option key={index} value={index}>
            {`${String(index).padStart(3, '0')} ${nm}`}
          </option>
        ))}
      </select>
    );
  }

  if (def.type === 'name') {
    return (
      <input
        className="namefield"
        maxLength={def.size}
        value={String(value)}
        disabled={disabled}
        onChange={(e) => props.onEdit(e.target.value)}
      />
    );
  }

  if (def.type === 'enum') {
    const current = typeof value === 'number' ? value : 0;
    return (
      <select
        value={current}
        disabled={disabled}
        onChange={(e) => props.onEdit(Number(e.target.value))}
      >
        {(def.options ?? []).map((option, index) => (
          <option key={option} value={index}>
            {option}
          </option>
        ))}
      </select>
    );
  }

  if (def.type === 'bit') {
    return (
      <span className="toggle-row">
        <input
          type="checkbox"
          checked={Boolean(value)}
          disabled={disabled}
          onChange={(e) => props.onEdit(e.target.checked)}
        />
      </span>
    );
  }

  // int8 (signed, centered), uint8, uint16 — slider + signed number field.
  const numeric = typeof value === 'number' ? value : min;
  return (
    <span className="control">
      <input
        type="range"
        min={min}
        max={max}
        value={numeric}
        disabled={disabled}
        onChange={(e) => props.onEdit(Number(e.target.value))}
      />
      <input
        type="number"
        min={min}
        max={max}
        value={numeric}
        disabled={disabled}
        onChange={(e) => props.onEdit(Number(e.target.value))}
      />
    </span>
  );
}
