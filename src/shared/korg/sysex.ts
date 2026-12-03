/** Frame-level builders and parsers for N264/N364 System Exclusive messages. */

import { SYSEX_START, SYSEX_END, KORG_ID, MODEL_N364, formatByte, Func } from './constants';
import { packKorg, unpackKorg } from './packing';

export interface SysExFrame {
  globalChannel: number;
  func: number;
  /** Raw bytes between the function code and the trailing F7 (still 7-bit). */
  body: Uint8Array;
  /** The whole original message including F0..F7. */
  message: Uint8Array;
}

/** True if `bytes` looks like a Korg N264/N364 exclusive message. */
export function isKorgN364(bytes: Uint8Array): boolean {
  return (
    bytes.length >= 5 &&
    bytes[0] === SYSEX_START &&
    bytes[1] === KORG_ID &&
    (bytes[2] & 0xf0) === 0x30 &&
    bytes[3] === MODEL_N364
  );
}

/** Parse a single complete message (F0..F7). Returns null if not an N364 frame. */
export function parseFrame(bytes: Uint8Array): SysExFrame | null {
  if (!isKorgN364(bytes)) return null;
  const hasEnd = bytes[bytes.length - 1] === SYSEX_END;
  const end = hasEnd ? bytes.length - 1 : bytes.length;
  return {
    globalChannel: bytes[2] & 0x0f,
    func: bytes[4],
    body: bytes.slice(5, end),
    message: hasEnd ? bytes.slice() : Uint8Array.from([...bytes, SYSEX_END]),
  };
}

/** Build a complete N364 SysEx message. `body` bytes must already be 7-bit. */
export function buildFrame(
  func: number,
  body: Uint8Array | number[] = [],
  globalChannel = 0,
): Uint8Array {
  const b = body instanceof Uint8Array ? body : Uint8Array.from(body);
  return Uint8Array.from([
    SYSEX_START,
    KORG_ID,
    formatByte(globalChannel),
    MODEL_N364,
    func & 0x7f,
    ...b,
    SYSEX_END,
  ]);
}

/** Split a buffer that may contain several concatenated messages into F0..F7 frames. */
export function splitSysEx(buffer: Uint8Array): Uint8Array[] {
  const out: Uint8Array[] = [];
  let start = -1;
  for (let i = 0; i < buffer.length; i++) {
    if (buffer[i] === SYSEX_START) start = i;
    else if (buffer[i] === SYSEX_END && start >= 0) {
      out.push(buffer.slice(start, i + 1));
      start = -1;
    }
  }
  return out;
}

/** Mode change (host -> synth): F0 42 3n 35 4E 0m 00 F7. */
export function buildModeChange(mode: number, globalChannel = 0): Uint8Array {
  return buildFrame(Func.MODE_CHANGE, [mode & 0x0f, 0x00], globalChannel);
}

/**
 * Realtime single Parameter Change (host -> synth):
 *   F0 42 3n 35 41 pLSB pMSB vLSB vMSB F7
 * Parameter number and value are 14-bit, little-endian (LSB first).
 * X3 cross-ref — validate value encoding against hardware.
 */
export function buildParamChange(param: number, value: number, globalChannel = 0): Uint8Array {
  const p = param & 0x3fff;
  const v = value & 0x3fff;
  return buildFrame(
    Func.PARAM_CHANGE,
    [p & 0x7f, (p >> 7) & 0x7f, v & 0x7f, (v >> 7) & 0x7f],
    globalChannel,
  );
}

/**
 * Best-effort dump request (host -> synth). The exact request format on N364 is
 * TO CONFIRM; in practice dumps are usually initiated from the synth front panel
 * (Global / Disk menu) and received by the editor. Exposed generically so it can
 * be validated against hardware.
 */
export function buildDumpRequest(func: number, globalChannel = 0): Uint8Array {
  return buildFrame(func, [], globalChannel);
}

/** Decode a dump body (Korg bit-bucket) into raw bytes. */
export function decodeDumpBody(body: Uint8Array): Uint8Array {
  return unpackKorg(body);
}

/** Encode raw bytes into a dump body (Korg bit-bucket). */
export function encodeDumpBody(raw: Uint8Array): Uint8Array {
  return packKorg(raw);
}
