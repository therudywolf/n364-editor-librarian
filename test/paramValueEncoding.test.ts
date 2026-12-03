import { describe, expect, it } from 'vitest';
import type { ParamDef } from '../src/shared/korg/paramMap';
import { readParam, writeParam } from '../src/shared/korg/paramValue';

/** Minimal helper to build a ParamDef for a single byte/word at a given offset. */
function makeDef(partial: Partial<ParamDef> & Pick<ParamDef, 'type' | 'offset'>): ParamDef {
  return {
    id: partial.id ?? 'test',
    label: partial.label ?? 'Test',
    tab: partial.tab ?? 'T',
    group: partial.group ?? 'G',
    size: partial.size ?? (partial.type === 'uint16' ? 2 : 1),
    confidence: partial.confidence ?? 'confirmed',
    ...partial,
  } as ParamDef;
}

describe('measured hardware value encoding', () => {
  describe('int8 (signed two\'s-complement)', () => {
    const def = makeDef({ id: 'bipolar', type: 'int8', offset: 0, min: -99, max: 99 });

    it('round-trips -2, 0, 1 as bytes 254, 0, 1', () => {
      const cases: Array<[number, number]> = [
        [-2, 254],
        [0, 0],
        [1, 1],
      ];
      for (const [logical, byte] of cases) {
        const out = writeParam(new Uint8Array(4), def, logical);
        expect(out[0]).toBe(byte);
        expect(readParam(out, def)).toBe(logical);
      }
    });

    it('round-trips -99 and +99', () => {
      const lo = writeParam(new Uint8Array(4), def, -99);
      expect(lo[0]).toBe(157); // -99 + 256
      expect(readParam(lo, def)).toBe(-99);

      const hi = writeParam(new Uint8Array(4), def, 99);
      expect(hi[0]).toBe(99);
      expect(readParam(hi, def)).toBe(99);
    });

    it('round-trips -50 and +50', () => {
      const lo = writeParam(new Uint8Array(4), def, -50);
      expect(lo[0]).toBe(206); // -50 + 256
      expect(readParam(lo, def)).toBe(-50);

      const hi = writeParam(new Uint8Array(4), def, 50);
      expect(hi[0]).toBe(50);
      expect(readParam(hi, def)).toBe(50);
    });

    it('ignores valueBase for int8', () => {
      const withBase = makeDef({ type: 'int8', offset: 0, min: -99, max: 99, valueBase: 64 });
      const out = writeParam(new Uint8Array(4), withBase, -2);
      expect(out[0]).toBe(254); // not 62 (valueBase ignored)
      expect(readParam(out, withBase)).toBe(-2);
    });

    it('clamps to [min, max]', () => {
      const out = writeParam(new Uint8Array(4), def, 200);
      expect(readParam(out, def)).toBe(99);
      const outLo = writeParam(new Uint8Array(4), def, -200);
      expect(readParam(outLo, def)).toBe(-99);
    });
  });

  describe('uint8 (unsigned)', () => {
    const def = makeDef({ id: 'level', type: 'uint8', offset: 0, min: 0, max: 99 });

    it('round-trips 0..99', () => {
      for (let v = 0; v <= 99; v++) {
        const out = writeParam(new Uint8Array(4), def, v);
        expect(out[0]).toBe(v);
        expect(readParam(out, def)).toBe(v);
      }
    });

    it('clamps above max', () => {
      const out = writeParam(new Uint8Array(4), def, 250);
      expect(out[0]).toBe(99);
      expect(readParam(out, def)).toBe(99);
    });
  });

  describe('bounds safety on a short buffer', () => {
    it('reads out-of-range numeric fields as 0', () => {
      const def = makeDef({ type: 'uint8', offset: 8, min: 0, max: 99 });
      const raw = new Uint8Array(4);
      expect(readParam(raw, def)).toBe(0);
    });

    it('reads out-of-range int8 fields as 0', () => {
      const def = makeDef({ type: 'int8', offset: 8, min: -99, max: 99 });
      const raw = new Uint8Array(4);
      expect(readParam(raw, def)).toBe(0);
    });

    it('reads out-of-range uint16 (partially past end) as 0', () => {
      const def = makeDef({ type: 'uint16', offset: 3, size: 2, byteOrder: 'lsb' });
      const raw = new Uint8Array(4); // offset 3 needs bytes 3 and 4; 4 is out of range
      expect(readParam(raw, def)).toBe(0);
    });

    it('reads out-of-range name fields as empty string', () => {
      const def = makeDef({ type: 'name', offset: 0, size: 10 });
      const raw = new Uint8Array(4);
      expect(readParam(raw, def)).toBe('');
    });

    it('reads out-of-range bit fields as false', () => {
      const def = makeDef({ type: 'bit', offset: 8, mask: 0x01 });
      const raw = new Uint8Array(4);
      expect(readParam(raw, def)).toBe(false);
    });

    it('skips out-of-range writes without throwing or growing the array', () => {
      const def = makeDef({ type: 'uint8', offset: 8, min: 0, max: 99 });
      const raw = new Uint8Array(4).fill(0x11);
      const out = writeParam(raw, def, 42);
      expect(out.length).toBe(4);
      // Unchanged bytes.
      expect(Array.from(out)).toEqual([0x11, 0x11, 0x11, 0x11]);
    });

    it('skips a uint16 write that runs past the end', () => {
      const def = makeDef({ type: 'uint16', offset: 3, size: 2, byteOrder: 'lsb' });
      const raw = new Uint8Array(4).fill(0x22);
      const out = writeParam(raw, def, 300);
      expect(out.length).toBe(4);
      expect(Array.from(out)).toEqual([0x22, 0x22, 0x22, 0x22]);
    });

    it('still returns a fresh copy even when the write is skipped', () => {
      const def = makeDef({ type: 'uint8', offset: 8 });
      const raw = new Uint8Array(4).fill(0x33);
      const out = writeParam(raw, def, 1);
      expect(out).not.toBe(raw);
    });
  });
});
