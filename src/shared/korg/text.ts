/**
 * Korg patch names are fixed-length 7-bit ASCII fields (space-padded). On the
 * N264/N364 program and combination names are 10 characters at offset 0 of the
 * unpacked patch block (CONFIRMED: visible as ASCII in real sysexdb.com dumps,
 * e.g. "Hyper:W", and consistent with the X3 PCG layout).
 */

const SPACE = 0x20;

/** Decode a fixed-length ASCII name field, trimming trailing spaces. */
export function decodeName(raw: Uint8Array, offset: number, length: number): string {
  let s = '';
  for (let i = 0; i < length; i++) {
    const c = raw[offset + i] ?? SPACE;
    s += c >= 0x20 && c < 0x7f ? String.fromCharCode(c) : ' ';
  }
  return s.replace(/\s+$/u, '');
}

/** Encode a string into a fixed-length, space-padded 7-bit ASCII field. */
export function encodeName(name: string, length: number): Uint8Array {
  const out = new Uint8Array(length).fill(SPACE);
  for (let i = 0; i < Math.min(length, name.length); i++) {
    const c = name.charCodeAt(i);
    out[i] = c >= 0x20 && c < 0x7f ? c : SPACE;
  }
  return out;
}
