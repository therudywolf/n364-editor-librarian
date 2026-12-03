/**
 * Pins the PROGRAM parameter offsets that were directly confirmed on real N364
 * hardware via one-knob-change captures (diffing test/fixtures/hw dumps against
 * the baseline). These must not regress.
 *
 *   offset 14  OSC1 Octave   (int8, observed 0xFF = -1)
 *   offset 17  OSC2 Octave   (int8, observed 0xFE = -2)  -> two's-complement
 *   offset 19  OSC2 Detune   (int8, observed 30)
 *   offset 50  OSC1 VDF Cutoff (uint8)  [first capture]
 *   offset 97  OSC2 VDF Cutoff (uint8)  [first capture]
 *   offset 71  OSC1 VDA EG Attack Time (uint8, observed 99)
 */
import { describe, it, expect } from 'vitest';
import { PROGRAM_PARAMS } from '../src/shared/korg/paramMap';
import { readParam, writeParam } from '../src/shared/korg/paramValue';

const byId = (id: string) => {
  const def = PROGRAM_PARAMS.find((p) => p.id === id);
  if (!def) throw new Error(`missing param ${id}`);
  return def;
};

describe('hardware-confirmed program parameter offsets', () => {
  const expected: Record<string, number> = {
    osc1_octave: 14,
    osc2_octave: 17,
    osc_detune: 19,
    osc1_vdf_cutoff: 50,
    osc2_vdf_cutoff: 97,
    osc1_vda_eg_attack_time: 71,
  };

  it('pins offsets and marks them confirmed', () => {
    for (const [id, offset] of Object.entries(expected)) {
      const def = byId(id);
      expect(def.offset, id).toBe(offset);
      expect(def.confidence, id).toBe('confirmed');
    }
  });

  it('bipolar params use signed two\'s-complement int8 with no valueBase', () => {
    for (const id of ['osc1_octave', 'osc2_octave', 'osc_detune']) {
      const def = byId(id);
      expect(def.type, id).toBe('int8');
      expect(def.valueBase, id).toBeUndefined();
    }
    // -1 stores 0xFF, -2 stores 0xFE (matches the captured bytes)
    const oct = byId('osc1_octave');
    expect(writeParam(new Uint8Array(164), oct, -1)[14]).toBe(0xff);
    expect(writeParam(new Uint8Array(164), oct, -2)[14]).toBe(0xfe);
    const negBuf = new Uint8Array(164);
    negBuf[14] = 0xfe;
    expect(readParam(negBuf, oct)).toBe(-2);
  });
});
