/**
 * Parser for the N264/N364 ALL_DATA dump (function 0x50).
 *
 * Wire format (HARDWARE-CONFIRMED from a real capture, byte-identical to the
 * factory PRELOAD.PCG):
 *
 *     F0 42 30 35 50 [3 header bytes] [ONE continuous bit-bucket packed stream] F7
 *
 * `unpackKorg(body[3:])` yields ~65410 raw bytes laid out as:
 *
 *     [0, 1708)        global / drum data
 *     [1708, 28908)    combinations: 200 blocks x 136 bytes
 *     [28908, 61708)   programs:     200 blocks x 164 bytes
 *     [61708, end)     trailing data
 *
 * The synth emits a companion func 0x56 message right after; that one is handled
 * separately (kept raw) in syxFile.ts.
 *
 * This module is part of the pure protocol core: no node/electron imports.
 */

import { Func } from './constants';
import { packKorg, unpackKorg } from './packing';
import { buildFrame } from './sysex';
import { parsePrograms } from './programParser';
import { parseCombinations } from './combiParser';
import { PROGRAM_SIZE, COMBI_SIZE } from './paramMap';
import type { Patch } from './model';

/** Number of patches per bank section (100 per bank x 2 banks A/B). */
export const ALL_DATA_PATCH_COUNT = 200;

/** Bytes of global / drum data preceding the combination section. */
export const GLOBAL_SECTION_SIZE = 1708;

/** Start offset of the combination section in the unpacked stream. */
export const COMBI_SECTION_OFFSET = GLOBAL_SECTION_SIZE;

/** Byte length of the whole combination section. */
export const COMBI_SECTION_SIZE = ALL_DATA_PATCH_COUNT * COMBI_SIZE; // 27200

/** Start offset of the program section (computed, not hard-coded). */
export const PROGRAM_SECTION_OFFSET = COMBI_SECTION_OFFSET + COMBI_SECTION_SIZE; // 28908

/** Byte length of the whole program section. */
export const PROGRAM_SECTION_SIZE = ALL_DATA_PATCH_COUNT * PROGRAM_SIZE; // 32800

/** Start offset of the trailing data (computed). */
export const TRAILING_SECTION_OFFSET = PROGRAM_SECTION_OFFSET + PROGRAM_SECTION_SIZE; // 61708

export interface AllDataSections {
  /** Decoded program patches (best-effort, may be short if the stream is truncated). */
  programs: Patch[];
  /** Decoded combination patches. */
  combinations: Patch[];
  /** Global / drum bytes that precede the combination section. */
  globalRaw: Uint8Array;
  /** Any bytes after the program section. */
  trailingRaw: Uint8Array;
  /** The full unpacked stream. */
  raw: Uint8Array;
}

/**
 * Parse a complete ALL_DATA (func 0x50) SysEx message (F0..F7) into its sections.
 *
 * Tolerates a stream that is shorter than expected: each slice is clamped to the
 * available length, so a truncated dump yields fewer patches instead of throwing.
 *
 * @throws if `message` is not a func 0x50 frame.
 */
export function parseAllData(message: Uint8Array): AllDataSections {
  // Locate the body between the function byte and the trailing F7. The frame is
  // F0 42 3n 35 <func> <body...> F7, so the func byte is at index 4 and the body
  // begins at index 5.
  if (message.length < 6) {
    throw new Error('parseAllData: message is too short to be an ALL_DATA frame.');
  }
  const func = message[4];
  if (func !== Func.ALL_DATA_DUMP) {
    throw new Error(
      `parseAllData: expected func 0x${Func.ALL_DATA_DUMP.toString(16)} (ALL_DATA), got 0x${func.toString(16)}.`,
    );
  }

  const hasEnd = message[message.length - 1] === 0xf7;
  const bodyEnd = hasEnd ? message.length - 1 : message.length;
  const body = message.subarray(5, bodyEnd);

  // Skip the 3-byte (still 7-bit) header that precedes the single packed stream,
  // then bit-bucket unpack the remainder.
  const packed = body.subarray(Math.min(3, body.length));
  const raw = unpackKorg(packed);

  // Clamp helper so a short stream never reads past the end.
  const slice = (start: number, end: number): Uint8Array =>
    raw.subarray(Math.min(start, raw.length), Math.min(end, raw.length));

  // The global section ends where the combination section begins.
  const globalRaw = slice(0, COMBI_SECTION_OFFSET);
  const combiBytes = slice(COMBI_SECTION_OFFSET, PROGRAM_SECTION_OFFSET);
  const programBytes = slice(PROGRAM_SECTION_OFFSET, TRAILING_SECTION_OFFSET);
  const trailingRaw = slice(TRAILING_SECTION_OFFSET, raw.length);

  // parsePrograms / parseCombinations already stop at a short final block, so a
  // truncated section simply yields fewer patches.
  const combinations = parseCombinations(combiBytes);
  const programs = parsePrograms(programBytes);

  return { programs, combinations, globalRaw, trailingRaw, raw };
}

/** 3-byte (still 7-bit) header that precedes the single packed stream in a 0x50 frame. */
const ALL_DATA_HEADER = [0x00, 0x00, 0x00];

/**
 * Copy `block` into a fresh `stride`-byte region: over-long blocks are truncated,
 * short blocks are left zero-padded. Mirrors the lenient slicing parseAllData
 * uses, so a slightly malformed patch never derails re-emission.
 */
function fitBlock(block: Uint8Array, stride: number): Uint8Array {
  const out = new Uint8Array(stride);
  out.set(block.subarray(0, stride));
  return out;
}

/**
 * Inverse of {@link parseAllData}: reconstruct the unpacked stream from edited
 * sections and re-emit it as a complete ALL_DATA (func 0x50) SysEx frame.
 *
 * The unpacked stream is rebuilt as:
 *
 *     globalRaw
 *   + combinations[0..200) each fitted to COMBI_SIZE (136)
 *   + programs[0..200)    each fitted to PROGRAM_SIZE (164)
 *   + trailingRaw
 *
 * Block counts are clamped to {@link ALL_DATA_PATCH_COUNT} and each block is
 * padded/truncated to its stride, so the layout stays byte-exact regardless of
 * minor input irregularities. The stream is then bit-bucket packed
 * ({@link packKorg}) behind the 3-byte header and wrapped with
 * {@link buildFrame}.
 *
 * Round-trips with parseAllData: parseAllData(buildAllData(parseAllData(msg)))
 * recovers identical global/combination/program bytes.
 */
export function buildAllData(
  args: {
    globalRaw: Uint8Array;
    combinations: Patch[];
    programs: Patch[];
    trailingRaw: Uint8Array;
  },
  globalChannel = 0,
): Uint8Array {
  const { globalRaw, combinations, programs, trailingRaw } = args;

  const combiCount = Math.min(combinations.length, ALL_DATA_PATCH_COUNT);
  const programCount = Math.min(programs.length, ALL_DATA_PATCH_COUNT);

  const stream = new Uint8Array(
    globalRaw.length +
      combiCount * COMBI_SIZE +
      programCount * PROGRAM_SIZE +
      trailingRaw.length,
  );

  let offset = 0;
  stream.set(globalRaw, offset);
  offset += globalRaw.length;

  for (let i = 0; i < combiCount; i++) {
    stream.set(fitBlock(combinations[i].raw, COMBI_SIZE), offset);
    offset += COMBI_SIZE;
  }

  for (let i = 0; i < programCount; i++) {
    stream.set(fitBlock(programs[i].raw, PROGRAM_SIZE), offset);
    offset += PROGRAM_SIZE;
  }

  stream.set(trailingRaw, offset);

  const packed = packKorg(stream);
  return buildFrame(Func.ALL_DATA_DUMP, [...ALL_DATA_HEADER, ...packed], globalChannel);
}
