import { describe, it, expect } from 'vitest';
import { effectFields, effectParamDefs, EFFECT_TYPE_NAMES } from '../src/shared/korg/effects';

describe('effect parameter unions (pcg.h)', () => {
  it('has 48 type names (0=No Effect + 47 algorithms)', () => {
    expect(EFFECT_TYPE_NAMES.length).toBe(48);
    expect(EFFECT_TYPE_NAMES[0]).toBe('No Effect');
    expect(EFFECT_TYPE_NAMES[13]).toBe('Stereo Delay');
  });

  it('maps reverb types (1-6) to reverb-time/hi-damp/pre-delay/EQ fields', () => {
    const f = effectFields(1);
    expect(f.map((x) => x.name)).toContain('Reverb Time');
    expect(f.map((x) => x.name)).toContain('Pre Delay');
    expect(f.map((x) => x.name)).toContain('EQ High');
    // zero padding bytes are skipped, so offsets stay within the 8-byte block
    expect(f.every((x) => x.offset + x.size <= 8)).toBe(true);
  });

  it('maps stereo delay (13/14) with 16-bit delay times', () => {
    const f = effectFields(13);
    const dl = f.find((x) => x.name === 'Delay Time L');
    const dr = f.find((x) => x.name === 'Delay Time R');
    expect(dl).toEqual({ name: 'Delay Time L', offset: 0, size: 2 });
    expect(dr).toEqual({ name: 'Delay Time R', offset: 4, size: 2 });
  });

  it('maps distortion (30/31) to drive/hot-spot/resonance/out-level', () => {
    expect(effectFields(30).map((x) => x.name)).toEqual(['Drive', 'Hot Spot', 'Resonance', 'Out Level']);
  });

  it('type 0 / out of range yields no fields', () => {
    expect(effectFields(0)).toEqual([]);
    expect(effectFields(99)).toEqual([]);
  });

  it('effectParamDefs offsets the fields from the slot base, 16-bit fields are uint16', () => {
    const defs = effectParamDefs(13, 144, 'Effects', 'Effect 1');
    const dl = defs.find((d) => d.label === 'Delay Time L')!;
    expect(dl.offset).toBe(144);
    expect(dl.type).toBe('uint16');
    expect(dl.byteOrder).toBe('lsb');
    const fb = defs.find((d) => d.label === 'Feedback')!;
    expect(fb.offset).toBe(146); // base 144 + offset 2
    expect(fb.type).toBe('uint8');
  });
});
