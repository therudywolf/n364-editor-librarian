/**
 * GLOBAL parameter map for the N264/N364, from the `pcg.h` GLOBAL struct, anchored
 * to the ALL-DATA (0x50) dump's global region by a hardware capture: changing
 * Master Tune moved exactly byte 0 of that region, so GLOBAL starts at offset 0 of
 * the unpacked global section and `masterTune` @0 is CONFIRMED. The remaining
 * offsets are `pcg.h` cross-references (x3-crossref) anchored by that byte.
 *
 * Offsets are relative to the start of the dump's global section (allData.globalRaw).
 * Pure core: no node/electron imports.
 */
import type { ParamDef } from './paramMap';

const X = 'x3-crossref' as const;

/** Byte length of the GLOBAL struct (pcg.h). */
export const GLOBAL_SIZE = 33;

const velocityCurves = ['1', '2', '3', '4', '5', '6', '7', '8'];
const scaleTypes = [
  'Equal Temp', 'Pure Major', 'Pure Minor', 'Arabic', 'Pythagorean', 'Werckmeister',
  'Kirnberger', 'Slendro', 'Pelog', 'User',
];
const scaleKeys = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];

export const GLOBAL_PARAMS: ParamDef[] = [
  { id: 'master_tune', label: 'Master Tune', tab: 'Global', group: 'Tuning', offset: 0, size: 1, type: 'int8', min: -50, max: 50, unit: 'cent', confidence: 'confirmed' },
  { id: 'key_transpose', label: 'Key Transpose', tab: 'Global', group: 'Tuning', offset: 1, size: 1, type: 'int8', min: -12, max: 12, unit: 'st', confidence: X },
  { id: 'damper_polarity', label: 'Damper Polarity', tab: 'Global', group: 'Pedals', offset: 2, size: 1, type: 'enum', min: 0, max: 1, options: ['(-)', '(+)'], confidence: X },
  { id: 'assignable_pedal', label: 'Assignable Pedal', tab: 'Global', group: 'Pedals', offset: 3, size: 1, type: 'uint8', min: 0, max: 99, confidence: X },
  { id: 'main_scale_type', label: 'Main Scale Type', tab: 'Global', group: 'Scale', offset: 10, size: 1, type: 'enum', min: 0, max: 9, options: scaleTypes, confidence: X },
  { id: 'main_scale_key', label: 'Main Scale Key', tab: 'Global', group: 'Scale', offset: 11, size: 1, type: 'enum', min: 0, max: 11, options: scaleKeys, confidence: X },
  { id: 'velocity_curve', label: 'Velocity Curve', tab: 'Global', group: 'Response', offset: 24, size: 1, type: 'enum', min: 0, max: 7, options: velocityCurves, confidence: X },
  { id: 'aftertouch_curve', label: 'After-Touch Curve', tab: 'Global', group: 'Response', offset: 25, size: 1, type: 'enum', min: 0, max: 7, options: velocityCurves, confidence: X },
  { id: 'sub_scale_type', label: 'Sub Scale Type', tab: 'Global', group: 'Scale', offset: 26, size: 1, type: 'enum', min: 0, max: 9, options: scaleTypes, confidence: X },
  { id: 'sub_scale_key', label: 'Sub Scale Key', tab: 'Global', group: 'Scale', offset: 27, size: 1, type: 'enum', min: 0, max: 11, options: scaleKeys, confidence: X },
];
