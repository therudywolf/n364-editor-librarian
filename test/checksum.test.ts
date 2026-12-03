import { describe, it, expect } from 'vitest';
import { korgChecksum, verifyChecksum } from '../src/shared/korg/checksum';

describe('Korg checksum', () => {
  it('is 0 for empty data', () => {
    expect(korgChecksum([])).toBe(0);
  });

  it('makes (sum + checksum) a multiple of 128', () => {
    for (const data of [[1], [0x7f, 0x7f], [10, 20, 30, 40], [0x40, 0x01, 0x7f, 0x33]]) {
      const cs = korgChecksum(data);
      const sum = data.reduce((a, b) => a + (b & 0x7f), 0) + cs;
      expect(sum % 128).toBe(0);
      expect(cs & 0x80).toBe(0);
    }
  });

  it('verifies a buffer with appended checksum', () => {
    const data = [0x12, 0x34, 0x05, 0x7f];
    const withCs = [...data, korgChecksum(data)];
    expect(verifyChecksum(withCs)).toBe(true);
    expect(verifyChecksum([...data, 0x01])).toBe(false);
  });
});
