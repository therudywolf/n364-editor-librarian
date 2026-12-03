/**
 * Best-effort reader for Korg "KORG5" container files (.PCG and .EXL) used by the
 * X3 / N364 family.
 *
 * The .EXL container (a SysEx wrapper) per community docs (korgx3.free.fr) is an
 * 18-byte header followed by raw SysEx:
 *   bytes 0..4   "KORG5" magic
 *   byte  5      file type
 *   bytes 6..14  reserved / padding
 *   bytes 15..16 payload length (little-endian)   [exact split TO CONFIRM]
 *   bytes 17..   raw SysEx data (F0..F7 ...)
 *
 * The binary .PCG (full bank container) layout is more involved (directory of
 * names, then program/combination/drum/global sections) and is only partially
 * documented; full parsing is left as a ROADMAP item. This module therefore:
 *   - detects the KORG5 magic and returns header info, and
 *   - extracts any embedded SysEx (F0..F7) so it can be routed through parseSyx.
 */

import { parseSyx } from './syxFile';
import type { ChecksumDiagnostic, ParseDiagnostic, Patch, SysExDump } from '../korg/model';
import { Func } from '../korg/constants';
import { parsePrograms } from '../korg/programParser';
import { parseCombinations } from '../korg/combiParser';
import { COMBI_SIZE, PROGRAM_SIZE } from '../korg/paramMap';
import { buildBankDump, reindexPatches } from '../korg/patchBank';

const MAGIC = [0x4b, 0x4f, 0x52, 0x47, 0x35]; // "KORG5"

export interface KorgContainerInfo {
  isKorg5: boolean;
  fileType?: number;
  declaredLength?: number;
  embeddedSysExOffset: number; // index of first 0xF0, or -1
}

export function inspectContainer(bytes: Uint8Array): KorgContainerInfo {
  const isKorg5 = MAGIC.every((b, i) => bytes[i] === b);
  const firstF0 = bytes.indexOf(0xf0);
  return {
    isKorg5,
    fileType: isKorg5 ? bytes[5] : undefined,
    declaredLength: isKorg5 ? bytes[15] | (bytes[16] << 8) : undefined,
    embeddedSysExOffset: firstF0,
  };
}

/**
 * Extract and parse any SysEx embedded in a container. Works for .EXL (SysEx
 * wrappers) and any file that simply contains F0..F7 messages. For binary .PCG
 * banks without embedded SysEx this returns an empty array (see ROADMAP).
 */
export function parseContainer(bytes: Uint8Array, source = 'container'): SysExDump[] {
  const firstF0 = bytes.indexOf(0xf0);
  if (firstF0 < 0) return parsePcg(bytes, source);
  return parseSyx(bytes.subarray(firstF0), source);
}

interface PcgSection {
  offset: number;
  length: number;
}

function readU32LE(bytes: Uint8Array, offset: number): number {
  return (
    (bytes[offset] ?? 0) |
    ((bytes[offset + 1] ?? 0) << 8) |
    ((bytes[offset + 2] ?? 0) << 16) |
    ((bytes[offset + 3] ?? 0) << 24)
  ) >>> 0;
}

function pcgSections(bytes: Uint8Array): PcgSection[] {
  const sections: PcgSection[] = [];
  for (let offset = 0x10; offset + 7 < bytes.length; offset += 8) {
    const sectionOffset = readU32LE(bytes, offset);
    const length = readU32LE(bytes, offset + 4);
    if (sectionOffset < 0x10 || length === 0 || sectionOffset + length > bytes.length) break;
    sections.push({ offset: sectionOffset, length });
    if (sectionOffset <= offset) break;
  }
  return sections;
}

function combineSections(bytes: Uint8Array, sections: PcgSection[]): Uint8Array {
  const total = sections.reduce((sum, section) => sum + section.length, 0);
  const out = new Uint8Array(total);
  let cursor = 0;
  for (const section of sections) {
    out.set(bytes.subarray(section.offset, section.offset + section.length), cursor);
    cursor += section.length;
  }
  return out;
}

function pcgDiagnostics(kind: 'program' | 'combination'): ParseDiagnostic[] {
  return [
    {
      level: 'info',
      code: 'pcg-section',
      message: `Parsed ${kind} data from KORG5 PCG sections.`,
      confidence: 'x3-crossref',
    },
  ];
}

function pcgChecksum(): ChecksumDiagnostic {
  return {
    status: 'absent',
    message: 'PCG sections are not SysEx frames and do not carry a SysEx checksum.',
    confidence: 'confirmed',
  };
}

function makeDump(
  func: number,
  kind: 'program' | 'combination',
  raw: Uint8Array,
  patches: Patch[],
  source: string,
): SysExDump {
  const list = reindexPatches(patches);
  return {
    func,
    kind,
    globalChannel: 0,
    raw,
    message: buildBankDump(kind === 'program' ? 'programs' : 'combinations', list),
    patches: list,
    source,
    diagnostics: pcgDiagnostics(kind),
    checksum: pcgChecksum(),
  };
}

// --- KORG5 .PCG writer ----------------------------------------------------
//
// Reproduces the on-disk layout observed in the real Korg N264/N364 factory
// preload disk (test/fixtures/pcg/PRELOAD.PCG). That file is, byte for byte:
//
//   0x00..0x0F  16-byte header: "KORG5" magic + 11 zero bytes.
//   0x10..0x57  section directory: 9 entries of (u32 LE offset, u32 LE size).
//   0x58..      section data, packed back-to-back in directory order:
//
//     idx  off     size   meaning
//      0     88    2000   NAME dir: 200 combination names (200 x 10 ASCII)
//      1   2088    2000   NAME dir: 200 program     names (200 x 10 ASCII)
//      2   4088      48   global section
//      3   4136    2640   drum section (bank A)
//      4   6776   13600   combi params bank A (100 x 136)
//      5  20376   16400   program params bank A (100 x 164)
//      6  36776    2640   drum section (bank B)
//      7  39416   13600   combi params bank B (100 x 136)
//      8  53016   16400   program params bank B (100 x 164)
//
// Total = 69416 bytes. parsePcg() recovers program/combi blocks (and their
// offset-0 names) from the four param sections (idx 4,5,7,8); the global/drum
// sections are not stride-aligned to 164/136, so they are ignored on read and
// may be zero-filled here without affecting the round-trip.

const PCG_HEADER_SIZE = 0x10;
const PCG_DIR_ENTRIES = 9;
const PCG_DIR_SIZE = PCG_DIR_ENTRIES * 8;
const PCG_DATA_START = PCG_HEADER_SIZE + PCG_DIR_SIZE; // 0x58 (88)

const PCG_NAME_DIR_SIZE = 2000; // 200 names x 10 bytes
const PCG_GLOBAL_SIZE = 48;
const PCG_DRUM_SIZE = 2640;
const PCG_PATCHES_PER_BANK = 100;
const PCG_BANKS = 2;
const PCG_PATCHES_TOTAL = PCG_PATCHES_PER_BANK * PCG_BANKS; // 200
const PCG_NAME_LENGTH = 10;
const PCG_COMBI_SECTION_SIZE = PCG_PATCHES_PER_BANK * COMBI_SIZE; // 13600
const PCG_PROG_SECTION_SIZE = PCG_PATCHES_PER_BANK * PROGRAM_SIZE; // 16400

export interface PcgInput {
  programs: Patch[];
  combinations: Patch[];
}

function writeU32LE(out: Uint8Array, offset: number, value: number): void {
  out[offset] = value & 0xff;
  out[offset + 1] = (value >>> 8) & 0xff;
  out[offset + 2] = (value >>> 16) & 0xff;
  out[offset + 3] = (value >>> 24) & 0xff;
}

/** Write `stride`-byte patch blocks into `out` at `base`, padding/truncating. */
function writePatchBlocks(
  out: Uint8Array,
  base: number,
  patches: Patch[],
  stride: number,
): void {
  for (let i = 0; i < patches.length && i < PCG_PATCHES_PER_BANK; i++) {
    const raw = patches[i]?.raw;
    if (raw) out.set(raw.subarray(0, stride), base + i * stride);
  }
}

/**
 * Write the 10-byte name for each patch into a NAME directory region. Names are
 * sourced from offset 0 of each patch block (the confirmed name location) so
 * they always agree with the param section data.
 */
function writeNameDir(out: Uint8Array, base: number, patches: Patch[]): void {
  for (let i = 0; i < PCG_PATCHES_TOTAL; i++) {
    const raw = patches[i]?.raw;
    if (raw) out.set(raw.subarray(0, PCG_NAME_LENGTH), base + i * PCG_NAME_LENGTH);
  }
}

/**
 * Build a valid KORG5 .PCG container from up to 200 programs and 200
 * combinations, matching the real PRELOAD.PCG directory order and offsets.
 *
 * Program/combination param blocks and their offset-0 names round-trip exactly
 * through {@link parsePcg}. The small global/drum sections are zero-filled
 * (they are not parsed back), so only their byte-for-byte reproduction is lost;
 * the directory still lists them at the correct offsets/sizes.
 */
export function buildPcg(input: PcgInput): Uint8Array {
  const programs = input.programs ?? [];
  const combinations = input.combinations ?? [];

  // Split each list into bank A (0..99) and bank B (100..199).
  const combiA = combinations.slice(0, PCG_PATCHES_PER_BANK);
  const combiB = combinations.slice(PCG_PATCHES_PER_BANK, PCG_PATCHES_TOTAL);
  const progA = programs.slice(0, PCG_PATCHES_PER_BANK);
  const progB = programs.slice(PCG_PATCHES_PER_BANK, PCG_PATCHES_TOTAL);

  // Section table in PRELOAD.PCG directory order.
  const sectionSizes = [
    PCG_NAME_DIR_SIZE, // 0: combi names
    PCG_NAME_DIR_SIZE, // 1: program names
    PCG_GLOBAL_SIZE, // 2: global
    PCG_DRUM_SIZE, // 3: drum bank A
    PCG_COMBI_SECTION_SIZE, // 4: combi params A
    PCG_PROG_SECTION_SIZE, // 5: program params A
    PCG_DRUM_SIZE, // 6: drum bank B
    PCG_COMBI_SECTION_SIZE, // 7: combi params B
    PCG_PROG_SECTION_SIZE, // 8: program params B
  ];

  const offsets: number[] = [];
  let cursor = PCG_DATA_START;
  for (const size of sectionSizes) {
    offsets.push(cursor);
    cursor += size;
  }
  const total = cursor;

  const out = new Uint8Array(total);

  // Header: "KORG5" magic, remainder of the 16-byte header left zero.
  out.set(MAGIC, 0);

  // Section directory: (u32 LE offset, u32 LE size) per entry.
  for (let i = 0; i < PCG_DIR_ENTRIES; i++) {
    const dirOffset = PCG_HEADER_SIZE + i * 8;
    writeU32LE(out, dirOffset, offsets[i]);
    writeU32LE(out, dirOffset + 4, sectionSizes[i]);
  }

  // NAME directories (combi names then program names) — fidelity only.
  writeNameDir(out, offsets[0], combinations);
  writeNameDir(out, offsets[1], programs);

  // global (idx 2) and drum A/B (idx 3, 6) left zero-filled.

  // Param sections in directory order: combiA, progA, combiB, progB.
  writePatchBlocks(out, offsets[4], combiA, COMBI_SIZE);
  writePatchBlocks(out, offsets[5], progA, PROGRAM_SIZE);
  writePatchBlocks(out, offsets[7], combiB, COMBI_SIZE);
  writePatchBlocks(out, offsets[8], progB, PROGRAM_SIZE);

  return out;
}

/**
 * Full-fidelity, in-place PCG editor.
 *
 * Copies the ORIGINAL KORG5 container byte-for-byte, then overwrites ONLY:
 *   - the program param sections   (length % {@link PROGRAM_SIZE} === 0), and
 *   - the combination param sections (length % {@link COMBI_SIZE} === 0),
 *
 * filling them, in the exact section order {@link parsePcg} consumes, from the
 * supplied `programs` / `combinations` patch lists (flattened across the bank-A
 * and bank-B sections). It then rewrites the two 2000-byte NAME directories
 * (combination names first, then program names; 10 ASCII bytes each) so the
 * directory always agrees with the freshly written block data.
 *
 * Everything else — the 16-byte header, the section directory, the global and
 * drum sections, and any filler — is preserved exactly as in `original`.
 *
 * Guards: if `original` is not a KORG5 container, the input is returned as a
 * copy unchanged. Writes are clamped to each section's declared bounds, so a
 * patch with too few/many `raw` bytes (or fewer patches than slots) can never
 * spill past its section.
 */
export function patchPcgInPlace(
  original: Uint8Array,
  programs: Patch[],
  combinations: Patch[],
): Uint8Array {
  const out = original.slice();
  if (!inspectContainer(out).isKorg5) return out;

  const sections = pcgSections(out);

  // Same selection (and order) parsePcg uses to recover blocks.
  const programSections = sections.filter(
    (s) => s.length >= PROGRAM_SIZE && s.length % PROGRAM_SIZE === 0,
  );
  const combiSections = sections.filter(
    (s) => s.length >= COMBI_SIZE && s.length % COMBI_SIZE === 0,
  );

  // Overwrite param blocks, flattening the patch list across sections in order.
  overwriteBlocks(out, programSections, programs, PROGRAM_SIZE);
  overwriteBlocks(out, combiSections, combinations, COMBI_SIZE);

  // NAME directories: the 2000-byte sections, in directory order, are
  // [combination names, program names]. Update them to match block names.
  const nameDirs = sections.filter((s) => s.length === PCG_NAME_DIR_SIZE);
  if (nameDirs[0]) overwriteNameDir(out, nameDirs[0], combinations);
  if (nameDirs[1]) overwriteNameDir(out, nameDirs[1], programs);

  return out;
}

/**
 * Overwrite the `stride`-byte blocks of the given sections (in order) from
 * `patches`, treating the sections as one contiguous run of slots. Each write
 * is clamped to the section so it can never overrun.
 */
function overwriteBlocks(
  out: Uint8Array,
  sections: PcgSection[],
  patches: Patch[],
  stride: number,
): void {
  let slot = 0;
  for (const section of sections) {
    const slots = Math.floor(section.length / stride);
    for (let i = 0; i < slots; i++, slot++) {
      const raw = patches[slot]?.raw;
      if (!raw) continue;
      const dest = section.offset + i * stride;
      const span = Math.min(stride, raw.length, out.length - dest);
      if (span > 0) out.set(raw.subarray(0, span), dest);
    }
  }
}

/**
 * Rewrite a 2000-byte NAME directory: 10 ASCII bytes per patch, sourced from
 * offset 0 of each patch's `raw` block so names always agree with block data.
 */
function overwriteNameDir(out: Uint8Array, section: PcgSection, patches: Patch[]): void {
  const slots = Math.floor(section.length / PCG_NAME_LENGTH);
  for (let i = 0; i < slots; i++) {
    const raw = patches[i]?.raw;
    if (!raw) continue;
    const dest = section.offset + i * PCG_NAME_LENGTH;
    const span = Math.min(PCG_NAME_LENGTH, raw.length, out.length - dest);
    if (span > 0) out.set(raw.subarray(0, span), dest);
  }
}

export function parsePcg(bytes: Uint8Array, source = 'pcg'): SysExDump[] {
  if (!inspectContainer(bytes).isKorg5) return [];
  const sections = pcgSections(bytes);
  const programSections = sections.filter((section) => section.length >= PROGRAM_SIZE && section.length % PROGRAM_SIZE === 0);
  const combiSections = sections.filter((section) => section.length >= COMBI_SIZE && section.length % COMBI_SIZE === 0);
  const dumps: SysExDump[] = [];
  if (programSections.length) {
    const raw = combineSections(bytes, programSections);
    dumps.push(makeDump(Func.PROGRAM_PARAM_DUMP, 'program', raw, parsePrograms(raw), source));
  }
  if (combiSections.length) {
    const raw = combineSections(bytes, combiSections);
    dumps.push(makeDump(Func.COMBI_PARAM_DUMP, 'combination', raw, parseCombinations(raw), source));
  }
  return dumps;
}
