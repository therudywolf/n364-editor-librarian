import { Func } from './constants';
import type { Patch, PatchKind } from './model';
import { COMBI_SIZE, PROGRAM_SIZE } from './paramMap';
import { buildFrame, encodeDumpBody } from './sysex';
import { parseSyx } from '../library/syxFile';

export type BankKind = 'programs' | 'combinations';

export function bankKindForPatchKind(kind: PatchKind): BankKind | null {
  if (kind === 'program') return 'programs';
  if (kind === 'combination') return 'combinations';
  return null;
}

export function patchKindForBankKind(kind: BankKind): PatchKind {
  return kind === 'programs' ? 'program' : 'combination';
}

export function patchSizeForBankKind(kind: BankKind): number {
  return kind === 'programs' ? PROGRAM_SIZE : COMBI_SIZE;
}

export function dumpFuncForBankKind(kind: BankKind): number {
  return kind === 'programs' ? Func.PROGRAM_PARAM_DUMP : Func.COMBI_PARAM_DUMP;
}

/**
 * Lenient bank serializer: each patch is written into exactly one `size`-byte
 * stride. Over-long `raw` is truncated, short `raw` is left zero-padded. This is
 * the resilient path used by exporters that must never throw on slightly
 * malformed library data. Use {@link buildBankRawStrict} when you need a hard
 * guarantee that every block was already the exact stride.
 */
export function buildBankRaw(kind: BankKind, patches: Patch[]): Uint8Array {
  const size = patchSizeForBankKind(kind);
  const out = new Uint8Array(size * patches.length);
  patches.forEach((patch, index) => {
    out.set(patch.raw.slice(0, size), index * size);
  });
  return out;
}

/**
 * Strict bank serializer: asserts that every patch block is already exactly the
 * stride for `kind` ({@link patchSizeForBankKind}). Throws a descriptive Error
 * on the first mismatch instead of silently padding/truncating. Use this on
 * write paths where a wrong-sized block indicates upstream corruption that must
 * not be papered over.
 */
export function buildBankRawStrict(kind: BankKind, patches: Patch[]): Uint8Array {
  const size = patchSizeForBankKind(kind);
  patches.forEach((patch, index) => {
    const actual = patch.raw?.length ?? 0;
    if (actual !== size) {
      throw new Error(
        `buildBankRawStrict: ${kind} patch #${index}` +
          (patch?.name ? ` ("${patch.name}")` : '') +
          ` has raw length ${actual}, expected exactly ${size} bytes ` +
          `(${kind === 'programs' ? 'PROGRAM_SIZE' : 'COMBI_SIZE'}).`,
      );
    }
  });
  const out = new Uint8Array(size * patches.length);
  patches.forEach((patch, index) => {
    out.set(patch.raw, index * size);
  });
  return out;
}

export function buildBankDump(kind: BankKind, patches: Patch[], globalChannel = 0): Uint8Array {
  return buildFrame(
    dumpFuncForBankKind(kind),
    [0x00, ...encodeDumpBody(buildBankRaw(kind, patches))],
    globalChannel,
  );
}

export function clonePatch(patch: Patch, index = patch.index): Patch {
  return {
    ...patch,
    index,
    raw: patch.raw.slice(),
    originalRaw: patch.originalRaw?.slice() ?? patch.raw.slice(),
  };
}

export function reindexPatches(patches: Patch[]): Patch[] {
  return patches.map((patch, index) => ({ ...patch, index }));
}

export interface ExportRoundTripResult {
  ok: boolean;
  message: string;
  /** Number of patches recovered when re-parsing the freshly built dump. */
  parsedCount: number;
}

/**
 * Build a bank dump from `patches`, re-parse the resulting on-wire message via
 * {@link parseSyx}, and report whether the round-trip recovered every patch
 * with byte-identical block data. This is a self-check for the export path: it
 * proves pack -> frame -> split -> unpack -> slice is lossless for the given
 * data without touching hardware.
 */
export function verifyExportRoundTrip(
  kind: BankKind,
  patches: Patch[],
  globalChannel = 0,
): ExportRoundTripResult {
  const size = patchSizeForBankKind(kind);
  const patchKind = patchKindForBankKind(kind);
  let message: Uint8Array;
  try {
    message = buildBankDump(kind, patches, globalChannel);
  } catch (err) {
    return {
      ok: false,
      message: `Failed to build ${kind} dump: ${(err as Error).message}`,
      parsedCount: 0,
    };
  }

  const dumps = parseSyx(message, 'roundtrip');
  const dump = dumps.find((d) => d.kind === patchKind);
  if (!dump) {
    return {
      ok: false,
      message: `Re-parsing the ${kind} dump produced no ${patchKind} dump.`,
      parsedCount: 0,
    };
  }

  const parsedCount = dump.patches.length;
  if (parsedCount !== patches.length) {
    return {
      ok: false,
      message: `Round-trip patch count mismatch: built ${patches.length} ${kind}, recovered ${parsedCount}.`,
      parsedCount,
    };
  }

  for (let i = 0; i < patches.length; i++) {
    const original = patches[i].raw.slice(0, size);
    const recovered = dump.patches[i].raw;
    if (recovered.length !== original.length) {
      return {
        ok: false,
        message: `Patch #${i} block length changed: ${original.length} -> ${recovered.length}.`,
        parsedCount,
      };
    }
    for (let b = 0; b < original.length; b++) {
      if (original[b] !== recovered[b]) {
        return {
          ok: false,
          message: `Patch #${i} byte ${b} changed: ${original[b]} -> ${recovered[b]}.`,
          parsedCount,
        };
      }
    }
  }

  return {
    ok: true,
    message: `Round-trip OK: ${parsedCount} ${kind} re-parsed byte-identically.`,
    parsedCount,
  };
}
