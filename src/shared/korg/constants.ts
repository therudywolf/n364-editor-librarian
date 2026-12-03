/**
 * Korg N264 / N364 System Exclusive constants.
 *
 * The N264/N364 share their MIDI exclusive model ID and protocol with the Korg
 * X2 / X3 / X5(D) "0-series" family. Framing is:
 *
 *     F0 42 3n 35 <func> [ data ... ] F7
 *      |  |  |  |    |
 *      |  |  |  |    +-- function code (see Func)
 *      |  |  |  +------- model ID 0x35  (N264/N364, X2/X3/X5D)
 *      |  |  +---------- 0x30 | global MIDI channel (0..15)
 *      |  +------------- 0x42 Korg manufacturer ID
 *      +---------------- 0xF0 SysEx start
 *
 * Confidence:
 *  - Framing, manufacturer 0x42, model 0x35: CONFIRMED from real N264/N364 .syx
 *    dumps on sysexdb.com and the Korg X3 Reference Guide (p.190).
 *  - Dump function codes 0x4C/0x4D/0x48/0x50: CONFIRMED from real dumps.
 *  - Host->synth / ack codes: cross-referenced from the X3 Reference Guide and
 *    marked accordingly. Validate against hardware before relying on them.
 *
 * See docs/SYSEX.md for the full annotated specification and source links.
 */

export const SYSEX_START = 0xf0;
export const SYSEX_END = 0xf7;

/** Korg manufacturer ID. */
export const KORG_ID = 0x42;

/** Model ID for N264 / N364 (also X2 / X3 / X5D). */
export const MODEL_N364 = 0x35;

/** Format/channel byte = 0x30 | (globalChannel & 0x0F). Channel 1 => 0x30. */
export function formatByte(globalChannel: number): number {
  return 0x30 | (globalChannel & 0x0f);
}

/**
 * SysEx function codes.
 *
 * `confirmed` flag in the comment indicates the code was observed in real
 * N264/N364 captures; otherwise it is an X3 cross-reference (TO CONFIRM).
 */
export const Func = {
  /** All Program bank dump (synth -> host). CONFIRMED. */
  PROGRAM_PARAM_DUMP: 0x4c,
  /** All Combination bank dump (synth -> host). CONFIRMED. */
  COMBI_PARAM_DUMP: 0x4d,
  /** All Sequence / Song data dump (synth -> host). CONFIRMED. */
  SEQUENCE_DATA_DUMP: 0x48,
  /** All Pattern dump (synth -> host), emitted after 0x50; contents TODO. */
  ALL_PATTERN_DUMP: 0x56,
  /** All Data dump: global + drumkit + combi + program (both directions). CONFIRMED.
   *  Host -> synth LOAD verified byte-perfect: the synth accepts a sent 0x50 and
   *  replies 0x23, and a re-dump is byte-identical to what was sent. */
  ALL_DATA_DUMP: 0x50,
  /** Global data dump (synth -> host). X3 cross-ref, TO CONFIRM. */
  GLOBAL_DATA_DUMP: 0x51,
  /** Drum data dump (synth -> host). X3 cross-ref, TO CONFIRM. */
  DRUM_DATA_DUMP: 0x52,
  /** Realtime single-parameter change (host -> synth). X3 cross-ref. */
  PARAM_CHANGE: 0x41,
  /** Mode change (host <-> synth). CONFIRMED: the synth transmits it on a
   *  front-panel mode change (observed `4E 06` = entering Global). */
  MODE_CHANGE: 0x4e,
  /** Data load completed (ACK, synth -> host). CONFIRMED: replied after the synth
   *  accepts a host-sent 0x50 ALL_DATA load. */
  DATA_LOAD_COMPLETED: 0x23,
  /** Data load error (NAK, synth -> host). X3 cross-ref. */
  DATA_LOAD_ERROR: 0x24,
  /** Write completed (synth -> host). X3 cross-ref. */
  WRITE_COMPLETED: 0x21,
  /** Write error (synth -> host). X3 cross-ref. */
  WRITE_ERROR: 0x22,
  /** Message format error (synth -> host). X3 cross-ref. */
  FORMAT_ERROR: 0x26,
} as const;

export type FuncName = keyof typeof Func;
export type FuncCode = (typeof Func)[FuncName];

/** Human-readable label for a function code (for the SysEx monitor). */
export function funcLabel(code: number): string {
  const entry = Object.entries(Func).find(([, v]) => v === code);
  return entry ? entry[0] : `UNKNOWN_0x${code.toString(16).padStart(2, '0')}`;
}

/** Operating modes used by MODE_CHANGE (X3 cross-ref). */
export const Mode = {
  COMBINATION: 0,
  COMBINATION_EDIT: 1,
  PROGRAM: 2,
  PROGRAM_EDIT: 3,
  SEQUENCER: 4,
  SEQUENCER_EDIT: 5,
  GLOBAL: 6,
  DISK: 7,
} as const;

export type ModeName = keyof typeof Mode;
