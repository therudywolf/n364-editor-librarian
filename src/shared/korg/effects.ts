/**
 * N264/N364 effect-parameter layouts — the 8-byte `EFFECTOV` union, transcribed
 * from Peter Lazarus' `pcg.h` (a third-party file, not in this repo; where to get it:
 * docs/research/N364_param_offsets.md). Each of the 47 effect
 * types interprets the 8 effect-parameter bytes differently; this maps an effect
 * TYPE byte (1..47) to the named fields inside its 8-byte block.
 *
 * Confidence: the union layout is `pcg.h` cross-reference (x3-crossref). Byte
 * signedness/ranges are not hardware-verified — values render as 0..255 unless a
 * field is a known 16-bit delay time. Pure core: no node/electron imports.
 */
import type { ParamDef } from './paramMap';
import type { Confidence } from './model';

export interface EffectField {
  /** Field label. */
  name: string;
  /** Byte offset within the 8-byte effect-param block. */
  offset: number;
  /** 1 = char, 2 = 16-bit little-endian (delay times). */
  size: 1 | 2;
}

/** Effect algorithm names, index 0..47 (0 = No Effect). */
export const EFFECT_TYPE_NAMES = [
  'No Effect', 'Hall', 'Ensemble Hall', 'Concert Hall', 'Room', 'Large Room', 'Live Stage',
  'Wet Plate', 'Dry Plate', 'Spring Reverb', 'Early Reflection 1', 'Early Reflection 2',
  'Early Reflection 3', 'Stereo Delay', 'Cross Delay', 'Stereo Chorus', 'Quadrature Chorus',
  'Crossover Chorus', 'Harmonic Chorus', 'Stereo Flanger', 'Crossover Flanger', 'Enhancer/Exciter',
  'Sub-mix Exciter', 'Stereo Phaser 1', 'Stereo Phaser 2', 'Phaser/Chorus', 'Rotary Speaker',
  'Auto Pan', 'Tremolo', 'Parametric EQ', 'Stereo Distortion', 'Distortion + Wah', 'Hyper Enhancer',
  'Distortion/Filter', 'Multitap Delay 1', 'Multitap Delay 2', 'Stereo Mod-Delay', 'Auto-pan Delay',
  'Chorus>Delay', 'Flanger>Delay', 'OD/Dist + Amp', 'Delay/Hall', 'Delay/Room', 'Delay/Chorus',
  'Delay/Flanger', 'Delay/Distortion', 'Delay/Rotary', 'Delay/Phaser',
];

// Helper: build a field list from [name, size?] pairs at consecutive offsets,
// skipping unnamed/zero padding via a '' name.
function fields(spec: Array<[string, (1 | 2)?]>): EffectField[] {
  const out: EffectField[] = [];
  let off = 0;
  for (const [name, size] of spec) {
    const sz = size ?? 1;
    if (name) out.push({ name, offset: off, size: sz });
    off += sz;
  }
  return out;
}

// Each layout keyed by its EFFECTOV union member; mapped to type ranges below.
const LAYOUTS: Record<string, EffectField[]> = {
  reverb: fields([['Reverb Time'], [''], ['Hi Damp'], ['Pre Delay'], ['ER Level'], [''], ['EQ High'], ['EQ Low']]), // e1: 1-6
  plate: fields([['Pre Delay L'], ['Pre Delay R'], ['ER Level'], ['Reverb Time'], ['Hi Damp']]), // e7: 7-9
  early: fields([['ER Time'], ['Pre Delay']]), // e10: 10-12
  stDelay: fields([['Delay Time L', 2], ['Feedback'], ['Hi Damp'], ['Delay Time R', 2]]), // e13: 13,14
  stChorus: fields([['Delay Time L', 2], ['Feedback L'], ['Hi Damp L'], ['Delay Time R', 2], ['Feedback R'], ['Hi Damp R']]), // e15: 15
  qChorus: fields([['Delay Time 1', 2], ['Delay Time 2', 2], ['Feedback']]), // e16: 16-18
  flanger: fields([['Mod Depth'], ['Mod Speed'], ['MG Status'], [''], ['Delay Time']]), // e19: 19,20
  exciter: fields([['Delay Time L'], ['Delay Time R'], ['Mod Speed'], ['Mod Depth'], ['Mod Waveform']]), // e21: 21,22
  phaser1: fields([['Delay Time L', 2], ['Delay Time R', 2], ['Mod Speed'], ['Mod Depth'], ['Filter Split']]), // e23: 23
  phaser2: fields([['Mod Depth']]), // e24: 24
  phChorus: fields([['Delay Time'], ['Mod Depth'], ['Mod Speed'], ['Resonance']]), // e25: 25-27
  tremolo: fields([['Blend'], ['Emphatic Pt']]), // e28: 28
  paramEnh: fields([['Harmonic Density'], ['Hot Spot'], ['Stereo Width'], ['Delay']]), // e29: 29
  distortion: fields([['Drive'], ['Hot Spot'], ['Resonance'], ['Out Level']]), // e30: 30,31
  distFilter: fields([['Mod Depth'], ['Mod Speed'], ['MG Status'], ['Feedback'], ['Manual']]), // e32: 32,33
  rotary: fields([['Vibrato Depth'], ['Acceleration'], ['Slow Speed'], ['Fast Speed']]), // e34: 34
  modDelay: fields([['Depth'], ['Speed'], ['MG Status'], ['Shape']]), // e35: 35,36
  eq: fields([['Low Freq'], ['Low Gain'], ['Mid Freq'], ['Mid Gain'], ['High Freq'], ['High Gain']]), // e37: 37
  chorusDelay: fields([['Delay Time'], ['Mod Speed'], ['Mod Depth'], ['Feedback'], ['Delay Time 2'], ['Feedback 2']]), // e38: 38,39
  odDistAmp: fields([['Delay Time', 2], ['Feedback'], ['High Damp'], ['Reverb'], ['High Damp 2'], ['Pre Delay']]), // e40: 40
  delayHall: fields([['Delay 1'], ['Delay 2'], ['Delay 3'], ['Delay 4'], ['Reverb Time'], ['High Damp'], ['Pre Delay']]), // e41: 41
  delayChorus: fields([['Delay 1'], ['Delay 2'], ['Delay 3'], ['Delay 4'], ['Depth'], ['Speed'], ['MG Status'], ['Feedback']]), // e42: 42,43
  delayDist: fields([['Delay Time', 2], ['Feedback'], ['Drive'], ['Hot Spot'], ['Resonance'], ['Out Level']]), // e44: 44,45
  delayRotary: fields([['Delay 1'], ['Delay 2'], ['Delay 3'], ['Delay 4'], ['Depth'], ['Speed'], ['Feedback']]), // e46: 46
  delayPhaser: fields([['Delay Time', 2], ['Feedback'], ['Acceleration'], ['Slow Speed'], ['Fast Speed'], ['Out Level']]), // e47: 47
};

// effect type (1..47) -> layout key
function layoutKey(type: number): keyof typeof LAYOUTS | null {
  if (type >= 1 && type <= 6) return 'reverb';
  if (type >= 7 && type <= 9) return 'plate';
  if (type >= 10 && type <= 12) return 'early';
  if (type === 13 || type === 14) return 'stDelay';
  if (type === 15) return 'stChorus';
  if (type >= 16 && type <= 18) return 'qChorus';
  if (type === 19 || type === 20) return 'flanger';
  if (type === 21 || type === 22) return 'exciter';
  if (type === 23) return 'phaser1';
  if (type === 24) return 'phaser2';
  if (type >= 25 && type <= 27) return 'phChorus';
  if (type === 28) return 'tremolo';
  if (type === 29) return 'paramEnh';
  if (type === 30 || type === 31) return 'distortion';
  if (type === 32 || type === 33) return 'distFilter';
  if (type === 34) return 'rotary';
  if (type === 35 || type === 36) return 'modDelay';
  if (type === 37) return 'eq';
  if (type === 38 || type === 39) return 'chorusDelay';
  if (type === 40) return 'odDistAmp';
  if (type === 41) return 'delayHall';
  if (type >= 42 && type <= 43) return 'delayChorus';
  if (type === 44 || type === 45) return 'delayDist';
  if (type === 46) return 'delayRotary';
  if (type === 47) return 'delayPhaser';
  return null;
}

/** Fields inside the 8-byte effect-param block for a given effect type. */
export function effectFields(type: number): EffectField[] {
  const key = layoutKey(type);
  return key ? LAYOUTS[key] : [];
}

/**
 * Build editable ParamDefs for one effect slot's 8 param bytes, given the slot's
 * base offset within the patch block and the currently selected effect type.
 * Returns [] for type 0 / unknown (the slot is "No Effect").
 */
export function effectParamDefs(
  type: number,
  baseOffset: number,
  tab: string,
  group: string,
  confidence: Confidence = 'x3-crossref',
): ParamDef[] {
  return effectFields(type).map((f) => ({
    id: `${group}_${f.name}`.toLowerCase().replace(/[^a-z0-9]+/g, '_'),
    label: f.name,
    tab,
    group,
    offset: baseOffset + f.offset,
    size: f.size,
    type: f.size === 2 ? 'uint16' : 'uint8',
    byteOrder: f.size === 2 ? 'lsb' : undefined,
    min: 0,
    max: f.size === 2 ? 65535 : 99,
    confidence,
  }));
}
