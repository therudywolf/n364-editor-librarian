import { describe, it, expect } from 'vitest';
import { packKorg, unpackKorg } from '../src/shared/korg/packing';

describe('Korg bit-bucket packing', () => {
  it('decodes the Korg N364 Pitstop reference vector', () => {
    // Source: https://pitstop.kenjin.net/developers.shtml
    const packed = [0x02, 0x07, 0x7f, 0x00, 0x00, 0x00, 0x00, 0x00];
    const expected = [0x07, 0xff, 0x00, 0x00, 0x00, 0x00, 0x00];
    expect([...unpackKorg(packed)]).toEqual(expected);
  });

  it('re-encodes the reference vector to the same bytes', () => {
    const raw = [0x07, 0xff, 0x00, 0x00, 0x00, 0x00, 0x00];
    const expected = [0x02, 0x07, 0x7f, 0x00, 0x00, 0x00, 0x00, 0x00];
    expect([...packKorg(raw)]).toEqual(expected);
  });

  it('round-trips arbitrary data (pack -> unpack === identity)', () => {
    for (const len of [0, 1, 6, 7, 8, 13, 14, 100, 154]) {
      const raw = Uint8Array.from({ length: len }, (_, i) => (i * 37 + 11) & 0xff);
      expect([...unpackKorg(packKorg(raw))]).toEqual([...raw]);
    }
  });

  it('keeps every emitted data byte 7-bit', () => {
    const raw = Uint8Array.from({ length: 64 }, () => 0xff);
    for (let i = 0; i < raw.length; i++) raw[i] = (i * 19) & 0xff;
    const packed = packKorg(raw);
    for (let i = 0; i < packed.length; i++) expect(packed[i] & 0x80).toBe(0);
  });
});
