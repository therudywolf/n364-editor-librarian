/** Pure helpers to parse and serialize .syx files (no filesystem access here). */

import { splitSysEx, parseFrame, decodeDumpBody } from '../korg/sysex';
import { kindForFunc } from '../korg/model';
import type { ChecksumDiagnostic, ParseDiagnostic, SysExDump } from '../korg/model';
import { Func } from '../korg/constants';
import { parsePrograms } from '../korg/programParser';
import { parseCombinations } from '../korg/combiParser';
import { parseAllData } from '../korg/allData';
import { COMBI_SIZE, PROGRAM_SIZE } from '../korg/paramMap';
import { verifyChecksum } from '../korg/checksum';

interface DecodedBulk {
  raw: Uint8Array;
  packedHeader: number[];
  diagnostics: ParseDiagnostic[];
}

function checksumDiagnostic(body: Uint8Array): ChecksumDiagnostic {
  if (body.length === 0) {
    return {
      status: 'absent',
      message: 'No checksum candidate in an empty SysEx body.',
      confidence: 'todo',
    };
  }
  if (verifyChecksum(body)) {
    return {
      status: 'valid',
      message: 'Trailing byte matches the Korg checksum formula, but N264/N364 coverage is not confirmed.',
      confidence: 'x3-crossref',
    };
  }
  return {
    status: 'unknown',
    message: 'Checksum presence and coverage are not confirmed for this dump type.',
    confidence: 'todo',
  };
}

function strideForFunc(func: number): number | null {
  return func === Func.PROGRAM_PARAM_DUMP
    ? PROGRAM_SIZE
    : func === Func.COMBI_PARAM_DUMP
      ? COMBI_SIZE
      : null;
}

function decodeBulkBody(func: number, body: Uint8Array): DecodedBulk {
  const stride = strideForFunc(func);
  if (!stride) return { raw: decodeDumpBody(body), packedHeader: [], diagnostics: [] };

  const candidates = [
    { packedHeader: [], raw: decodeDumpBody(body) },
    { packedHeader: body.length ? [body[0]] : [], raw: decodeDumpBody(body.subarray(1)) },
  ];
  const scored = candidates.map((candidate) => ({
    ...candidate,
    remainder: candidate.raw.length % stride,
    count: Math.floor(candidate.raw.length / stride),
    nameScore: nameCandidateScore(candidate.raw, stride),
  }));
  const [plain, withHeader] = scored;
  const best =
    withHeader.remainder === 0 &&
    (withHeader.count === 200 || withHeader.nameScore > plain.nameScore + 2)
      ? withHeader
      : plain;

  const diagnostics: ParseDiagnostic[] = [];
  if (best.packedHeader.length) {
    diagnostics.push({
      level: 'info',
      code: 'packed-body-header',
      message: `Skipped ${best.packedHeader.length} byte packed-body header before bit-bucket unpacking.`,
      confidence: 'confirmed',
    });
  }

  return { raw: best.raw, packedHeader: best.packedHeader, diagnostics };
}

function nameCandidateScore(raw: Uint8Array, stride: number): number {
  const count = Math.min(8, Math.floor(raw.length / stride));
  let score = 0;
  for (let patch = 0; patch < count; patch++) {
    const offset = patch * stride;
    for (let i = 0; i < 10; i++) {
      const byte = raw[offset + i] ?? 0;
      if (byte >= 0x21 && byte < 0x7f) score += 2;
      else if (byte === 0x20) score += 1;
      else if (byte !== 0x00) score -= 1;
    }
  }
  return score;
}

function strideDiagnostics(func: number, raw: Uint8Array): ParseDiagnostic[] {
  const diagnostics: ParseDiagnostic[] = [];
  const stride = strideForFunc(func);
  if (!stride) return diagnostics;
  const remainder = raw.length % stride;
  diagnostics.push({
    level: 'info',
    code: 'stride-crossref',
    message: `Parsed with ${stride}-byte blocks from X3 cross-reference data.`,
    confidence: 'x3-crossref',
  });
  if (remainder !== 0) {
    diagnostics.push({
      level: 'warning',
      code: 'stride-remainder',
      message: `Unpacked payload has ${remainder} trailing byte(s) after fixed-stride slicing.`,
      confidence: 'todo',
    });
  }
  return diagnostics;
}

/** Parse a buffer of one or more concatenated SysEx messages into dumps. */
export function parseSyx(bytes: Uint8Array, source = 'file'): SysExDump[] {
  const dumps: SysExDump[] = [];
  for (const message of splitSysEx(bytes)) {
    const frame = parseFrame(message);
    if (!frame) continue;

    // ALL_DATA (func 0x50): a single packed stream carrying global, combinations
    // and programs. parseAllData skips the 3-byte header and unpacks the whole
    // stream, which is the correct `raw` for this dump type.
    if (frame.func === Func.ALL_DATA_DUMP) {
      const sections = parseAllData(frame.message);
      const diagnostics: ParseDiagnostic[] = [
        {
          level: 'info',
          code: 'alldata-sections',
          message: `ALL_DATA dump: ${sections.programs.length} programs, ${sections.combinations.length} combinations, ${sections.globalRaw.length}-byte global, ${sections.trailingRaw.length}-byte trailing.`,
          confidence: 'confirmed',
        },
      ];
      dumps.push({
        func: frame.func,
        kind: kindForFunc(frame.func),
        globalChannel: frame.globalChannel,
        // Full unpacked stream; global/trailing live inside it at known offsets.
        raw: sections.raw,
        message: frame.message,
        // Combinations first, then programs — each patch carries its own kind.
        patches: [...sections.combinations, ...sections.programs],
        source,
        diagnostics,
        checksum: checksumDiagnostic(frame.body),
      });
      continue;
    }

    const decoded = decodeBulkBody(frame.func, frame.body);
    const raw = decoded.raw;
    const diagnostics = [...decoded.diagnostics, ...strideDiagnostics(frame.func, raw)];
    const dump: SysExDump = {
      func: frame.func,
      kind: kindForFunc(frame.func),
      globalChannel: frame.globalChannel,
      raw,
      message: frame.message,
      patches: [],
      source,
      diagnostics,
      checksum: checksumDiagnostic(frame.body),
    };
    if (frame.func === Func.PROGRAM_PARAM_DUMP) dump.patches = parsePrograms(raw);
    else if (frame.func === Func.COMBI_PARAM_DUMP) dump.patches = parseCombinations(raw);
    dumps.push(dump);
  }
  return dumps;
}

/** Concatenate several on-wire messages into a single .syx buffer. */
export function serializeSyx(messages: Uint8Array[]): Uint8Array {
  const total = messages.reduce((n, m) => n + m.length, 0);
  const out = new Uint8Array(total);
  let offset = 0;
  for (const m of messages) {
    out.set(m, offset);
    offset += m.length;
  }
  return out;
}
