import type { Patch } from '../shared/korg/model';
import type { BankDiff } from '../shared/library/library';

export interface LogLine {
  id: number;
  dir: 'in' | 'out' | 'sys' | 'warn' | 'error';
  text: string;
}

export type BankKindUI = 'programs' | 'combinations';

/**
 * Anything selectable in the library pane. The two banks are index-addressed;
 * the single editable GLOBAL entity is selected as `{ list: 'global' }`.
 */
export type SelectionKindUI = BankKindUI | 'global';

/**
 * An immutable snapshot of the editable library state. Pushed onto the
 * undo/redo stacks before every mutating action so it can be restored verbatim.
 * `global` is the single editable GLOBAL patch (or null when no ALL_DATA dump
 * has been received yet).
 */
export interface HistorySnapshot {
  programs: Patch[];
  combis: Patch[];
  global: Patch | null;
}

/**
 * The diff of one bank against its received/loaded baseline, plus the per-row
 * lookup sets the LibraryView uses to highlight changed/renamed rows.
 */
export interface BankDiffSummary {
  diff: BankDiff;
  /** Absolute indices that differ from baseline (bytes changed). */
  changed: Set<number>;
  /** Absolute indices whose name differs from baseline. */
  renamed: Set<number>;
  /** Indices present now but not in the baseline. */
  added: Set<number>;
  /** Indices present in the baseline but not now. */
  removed: Set<number>;
}

/**
 * User-mapped realtime PARAM_CHANGE (0x41) numbers, keyed by ParamDef id.
 * Populated in-app via MIDI-learn and persisted to localStorage. The value is
 * the 14-bit realtime parameter number the synth emits for that control.
 */
export type LearnedChanges = Record<string, number>;

/** Which half of a 200-slot bank a patch lives in. */
export type BankHalf = 'A' | 'B';

/**
 * A selection refers to an absolute index (0..199) within the programs or
 * combinations list (bank A = slots 0..99, bank B = slots 100..199), or the
 * single GLOBAL entity (`{ list: 'global', index: 0 }`).
 */
export type Selection = { list: SelectionKindUI; index: number } | null;

/**
 * A drag-and-drop reorder request: move a patch within `list` from absolute
 * index `from` to absolute index `to`.
 */
export interface Reorder {
  list: BankKindUI;
  from: number;
  to: number;
}

/** Number of slots per bank half (A or B). */
export const BANK_HALF_SIZE = 100;

/** Absolute index range that belongs to a bank half. */
export function bankHalfRange(half: BankHalf): { start: number; end: number } {
  return half === 'A'
    ? { start: 0, end: BANK_HALF_SIZE }
    : { start: BANK_HALF_SIZE, end: BANK_HALF_SIZE * 2 };
}

/** The bank half an absolute slot index belongs to. */
export function bankHalfForIndex(index: number): BankHalf {
  return index < BANK_HALF_SIZE ? 'A' : 'B';
}

/** Mirror slot in the other bank half (0..99 <-> 100..199). */
export function mirrorIndex(index: number): number {
  return index < BANK_HALF_SIZE ? index + BANK_HALF_SIZE : index - BANK_HALF_SIZE;
}
