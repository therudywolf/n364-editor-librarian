import { describe, it, expect } from 'vitest';
import { GLOBAL_PARAMS, GLOBAL_SIZE } from '../src/shared/korg/globalMap';
import { readParam, writeParam } from '../src/shared/korg/paramValue';

const byId = (id: string) => GLOBAL_PARAMS.find((p) => p.id === id)!;

describe('GLOBAL parameter map (pcg.h + hardware anchor)', () => {
  it('Master Tune is at offset 0 and hardware-confirmed', () => {
    const mt = byId('master_tune');
    expect(mt.offset).toBe(0);
    expect(mt.confidence).toBe('confirmed');
    expect(mt.type).toBe('int8'); // signed: +50 -> byte 50, -50 -> byte 206
  });

  it('master tune round-trips as signed cents within the global block', () => {
    const mt = byId('master_tune');
    const raw = new Uint8Array(GLOBAL_SIZE);
    expect(writeParam(raw, mt, 50)[0]).toBe(50);
    expect(readParam(writeParam(raw, mt, -50), mt)).toBe(-50);
  });

  it('all offsets fit inside the 33-byte GLOBAL struct', () => {
    for (const def of GLOBAL_PARAMS) expect(def.offset + def.size).toBeLessThanOrEqual(GLOBAL_SIZE);
  });
});
