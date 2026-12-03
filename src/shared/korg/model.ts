/** Domain model for parsed N364 SysEx data and the in-memory library. */

export type Confidence = 'confirmed' | 'x3-crossref' | 'todo';

export type PatchKind =
  | 'program'
  | 'combination'
  | 'drumkit'
  | 'global'
  | 'sequence'
  | 'alldata'
  | 'unknown';

export type DiagnosticLevel = 'info' | 'warning' | 'error';

export interface ParseDiagnostic {
  level: DiagnosticLevel;
  code: string;
  message: string;
  confidence?: Confidence;
}

export type ChecksumStatus = 'valid' | 'invalid' | 'absent' | 'unknown';

export interface ChecksumDiagnostic {
  status: ChecksumStatus;
  message: string;
  confidence: Confidence;
}

/** A single addressable patch (program, combination, ...). */
export interface Patch {
  kind: PatchKind;
  /** Slot index within its bank, or -1 if unknown. */
  index: number;
  name: string;
  /** Unpacked raw bytes for this patch block. */
  raw: Uint8Array;
  source?: string;
  dirty?: boolean;
  originalRaw?: Uint8Array;
}

/** One decoded SysEx dump message. */
export interface SysExDump {
  func: number;
  kind: PatchKind;
  globalChannel: number;
  /** Unpacked payload (after Korg bit-bucket decoding). */
  raw: Uint8Array;
  /** Original on-wire message (F0..F7), for re-sending verbatim. */
  message: Uint8Array;
  patches: Patch[];
  source?: string;
  diagnostics: ParseDiagnostic[];
  checksum: ChecksumDiagnostic;
}

/**
 * Decomposed sections of an All Data (0x50) dump, for the allData parser.
 * Optional helper: importers may use this shape or define their own.
 */
export interface AllDataSections {
  programs: Patch[];
  combinations: Patch[];
  globalRaw: Uint8Array;
  trailingRaw: Uint8Array;
}

/** Aggregated, browsable library. */
export interface Library {
  programs: Patch[];
  combinations: Patch[];
  drumkits: Patch[];
  globals: SysExDump[];
  other: SysExDump[];
}

export function emptyLibrary(): Library {
  return { programs: [], combinations: [], drumkits: [], globals: [], other: [] };
}

export function kindForFunc(func: number): PatchKind {
  switch (func) {
    case 0x4c:
      return 'program';
    case 0x4d:
      return 'combination';
    case 0x48:
      return 'sequence';
    case 0x50:
      return 'alldata';
    case 0x51:
      return 'global';
    case 0x52:
      return 'drumkit';
    default:
      return 'unknown';
  }
}
