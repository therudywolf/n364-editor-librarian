import { describe, expect, it } from 'vitest';
import { PROGRAM_PARAMS, PROGRAM_SIZE, type ParamDef } from '../src/shared/korg/paramMap';
import { readParam, writeParam } from '../src/shared/korg/paramValue';
import { encodeName } from '../src/shared/korg/text';

function def(id: string) {
  const found = PROGRAM_PARAMS.find((param) => param.id === id);
  if (!found) throw new Error(`Missing param ${id}`);
  return found;
}

describe('parameter value helpers', () => {
  it('edits fixed-length patch names without touching other bytes', () => {
    const raw = new Uint8Array(16);
    raw.fill(0x55);
    raw.set(encodeName('Init', 10), 0);
    const next = writeParam(raw, def('name'), 'GlassPad');
    expect(readParam(next, def('name'))).toBe('GlassPad');
    expect(next[10]).toBe(0x55);
  });

  it('round-trips a uint8 param through valueBase storage (backward-compat path)', () => {
    // Bipolar fields now use signed int8; valueBase is only the legacy fallback
    // for non-int8 numeric defs, exercised here with an inline def.
    const biased: ParamDef = {
      id: 'biased', label: 'Biased', tab: 'T', group: 'G',
      offset: 5, size: 1, type: 'uint8', min: -24, max: 24, valueBase: 64, confidence: 'todo',
    };
    const raw = new Uint8Array(PROGRAM_SIZE);
    const next = writeParam(raw, biased, -12);
    expect(next[biased.offset]).toBe(52); // -12 + 64
    expect(readParam(next, biased)).toBe(-12);
  });

  it('reads/writes a masked enum (waveform in a packed byte) preserving other bits', () => {
    const wave: ParamDef = {
      id: 'wave', label: 'Wave', tab: 'T', group: 'G',
      offset: 0, size: 1, type: 'enum', min: 0, max: 4, mask: 0x0f,
      options: ['Tri', 'Saw', 'Sqr', 'S/H', 'Rnd'], confidence: 'x3-crossref',
    };
    const raw = Uint8Array.of(0x80 | 0x03); // key-sync bit set + waveform 3
    expect(readParam(raw, wave)).toBe(3);
    const next = writeParam(raw, wave, 4);
    expect(next[0]).toBe(0x84); // waveform -> 4, top bit preserved
  });

  it('sets and clears bit fields in packed bytes', () => {
    const raw = new Uint8Array(PROGRAM_SIZE);
    const hold = def('hold');
    const on = writeParam(raw, hold, true);
    expect(on[hold.offset] & (hold.mask ?? 0x01)).toBe(1);
    const off = writeParam(on, hold, false);
    expect(off[hold.offset] & (hold.mask ?? 0x01)).toBe(0);
  });
});
