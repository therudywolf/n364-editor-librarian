/**
 * Korg "bit-bucket" 7-bit packing used by the N264/N364 (and X2/X3/X5D) for bulk
 * SysEx dumps. MIDI data bytes must have bit 7 = 0, so Korg groups the binary
 * payload into blocks of up to 8 bytes:
 *
 *     [ bucket ][ d0 ][ d1 ] ... [ d6 ]
 *
 * `bucket` carries the high bit (MSB) of each of the following 7 data bytes:
 * bit `i` of `bucket` (i = 0..6) holds bit 7 of data byte `di`. Each emitted
 * `di` then carries only its low 7 bits.
 *
 * Bit order is LOW-BIT-FIRST (bit 0 -> d0). This is CONFIRMED by the Korg
 * N264/N364 Pitstop "Developer Corner" worked example:
 *
 *     unpack(02 07 7F 00 00 00 00 00) === 07 FF 00 00 00 00 00
 *
 * (bucket 0x02 has bit 1 set -> data byte d1 (0x7F) gets its MSB -> 0xFF.)
 *
 * Source: https://pitstop.kenjin.net/developers.shtml
 */

function toBytes(input: Uint8Array | number[]): Uint8Array {
  return input instanceof Uint8Array ? input : Uint8Array.from(input);
}

/** Decode Korg bit-bucket packed data back to raw 8-bit bytes. */
export function unpackKorg(packed: Uint8Array | number[]): Uint8Array {
  const src = toBytes(packed);
  const out: number[] = [];
  let i = 0;
  while (i < src.length) {
    const bucket = src[i++];
    for (let j = 0; j < 7 && i < src.length; j++) {
      const msb = (bucket >> j) & 1;
      out.push((src[i++] & 0x7f) | (msb << 7));
    }
  }
  return Uint8Array.from(out);
}

/** Encode raw 8-bit bytes into Korg bit-bucket packed form. */
export function packKorg(data: Uint8Array | number[]): Uint8Array {
  const src = toBytes(data);
  const out: number[] = [];
  for (let i = 0; i < src.length; i += 7) {
    let bucket = 0;
    const group: number[] = [];
    for (let j = 0; j < 7 && i + j < src.length; j++) {
      const byte = src[i + j];
      if (byte & 0x80) bucket |= 1 << j;
      group.push(byte & 0x7f);
    }
    out.push(bucket, ...group);
  }
  return Uint8Array.from(out);
}
