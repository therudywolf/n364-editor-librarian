/**
 * Data-driven parameter map for the N264/N364 Program and Combination.
 *
 * Offsets and ranges live here only — never hard-code a byte offset in a parser
 * or component. The layout is reconstructed from docs/research/N364_param_offsets.md
 * (pcg.h + JSynthLib X3 cross-reference) plus hardware capture for VDF Cutoff.
 *
 * Value encoding (measured from 200 factory programs):
 *   - unsigned   -> type 'uint8'  (plain byte, usually 0..99)
 *   - bipolar    -> type 'int8'   (SIGNED 8-bit two's-complement; NO valueBase)
 *   - enum       -> type 'enum'   (small unsigned index + options[])
 *   - 16-bit sel -> type 'uint16' (little-endian, byteOrder 'lsb')
 *   - bitfields  -> type 'bit'    (mask)
 */

import type { Confidence } from './model';

export type ParamType = 'name' | 'uint8' | 'int8' | 'uint16' | 'enum' | 'bit';
export type ByteOrder = 'lsb' | 'msb';

export interface ParamDef {
  /** Stable identifier (snake_case). */
  id: string;
  /** Human label for the UI. */
  label: string;
  /** High-level editor tab. */
  tab: string;
  /** UI grouping inside the tab. */
  group: string;
  /** Byte offset within the *unpacked* patch block. */
  offset: number;
  /** Field size in bytes. */
  size: number;
  type: ParamType;
  min?: number;
  max?: number;
  /**
   * Legacy: logical value is stored value minus this base. Retained for
   * backward-compat ONLY. New bipolar fields MUST use type 'int8' (signed
   * two's-complement) and MUST NOT set this.
   */
  valueBase?: number;
  /** Bit mask for boolean/packed values. */
  mask?: number;
  byteOrder?: ByteOrder;
  /** Parameter number for realtime Parameter Change (func 0x41), if known. */
  change?: number;
  confidence: Confidence;
  /** Enum labels, when type === 'enum'. */
  options?: string[];
  unit?: string;
  readOnly?: boolean;
}

export const PROGRAM_NAME_OFFSET = 0;
export const PROGRAM_NAME_LENGTH = 10;
/** Program block stride in the unpacked dump (hardware-confirmed: 164 bytes). */
export const PROGRAM_SIZE = 164;

export const COMBI_NAME_OFFSET = 0;
export const COMBI_NAME_LENGTH = 10;
/** Combination block stride in the unpacked dump (hardware-confirmed: 136 bytes). */
export const COMBI_SIZE = 136;

/** Confidence shorthands. */
const X = 'x3-crossref' as const;
const T = 'todo' as const;

const oscModes = ['Single', 'Double', 'Drum'];
const mgWaveforms = ['Triangle', 'Saw', 'Square', 'S/H', 'Random'];

/** Effect-type names, index 0..47 (No Effect plus 47 algorithms). */
const EFFECT_TYPES = ["No Effect","Hall","Ensemble Hall","Concert Hall","Room","Large Room","Live Stage","Wet Plate","Dry Plate","Spring Reverb","Early Reflection 1","Early Reflection 2","Early Reflection 3","Stereo Delay","Cross Delay","Stereo Chorus","Quadrature Chorus","Crossover Chorus","Harmonic Chorus","Stereo Flanger","Crossover Flanger","Enhancer/Exciter","Sub-mix Exciter","Stereo Phaser 1","Stereo Phaser 2","Phaser/Chorus","Rotary Speaker","Auto Pan","Tremolo","Parametric EQ","Stereo Distortion","Distortion + Wah","Hyper Enhancer","Distortion/Filter","Multitap Delay 1","Multitap Delay 2","Stereo Mod-Delay","Auto-pan Delay","Chorus>Delay","Flanger>Delay","OD/Dist + Amp","Delay/Hall","Delay/Room","Delay/Chorus","Delay/Flanger","Delay/Distortion","Delay/Rotary","Delay/Phaser"];

function p(def: ParamDef): ParamDef {
  return def;
}

// ---------------------------------------------------------------------------
// PROGRAM (164 B) = name(0..9) + header(10..39) + OSC1(40..86) + OSC2(87..133)
//                   + filler(134) + EFFECT(135..163)
// ---------------------------------------------------------------------------

const PROGRAM_OSC1_BASE = 40;
const PROGRAM_OSC2_BASE = 87;
const PROGRAM_EFFECT_BASE = 135;

const programGeneral: ParamDef[] = [
  p({ id: 'name', label: 'Program Name', tab: 'General', group: 'Identity', offset: 0, size: 10, type: 'name', confidence: 'confirmed' }),
  p({ id: 'osc_mode', label: 'Oscillator Mode', tab: 'General', group: 'Voice', offset: 10, size: 1, type: 'enum', min: 0, max: 2, options: oscModes, confidence: X }),
  p({ id: 'hold', label: 'Hold', tab: 'General', group: 'Voice', offset: 11, size: 1, type: 'bit', mask: 0x01, confidence: X }),
  p({ id: 'assign', label: 'Assign (Poly/Mono)', tab: 'General', group: 'Voice', offset: 11, size: 1, type: 'bit', mask: 0x02, confidence: X }),
];

const programOsc: ParamDef[] = [
  p({ id: 'osc1_multisound', label: 'OSC1 Multisound', tab: 'OSC', group: 'OSC1 Source', offset: 12, size: 2, type: 'uint16', min: 0, max: 429, byteOrder: 'lsb', confidence: X }),
  p({ id: 'osc1_octave', label: 'OSC1 Octave', tab: 'OSC', group: 'OSC1 Source', offset: 14, size: 1, type: 'int8', min: -2, max: 1, unit: 'oct', confidence: 'confirmed' }),
  p({ id: 'osc2_multisound', label: 'OSC2 Multisound', tab: 'OSC', group: 'OSC2 Source', offset: 15, size: 2, type: 'uint16', min: 0, max: 429, byteOrder: 'lsb', confidence: X }),
  p({ id: 'osc2_octave', label: 'OSC2 Octave', tab: 'OSC', group: 'OSC2 Source', offset: 17, size: 1, type: 'int8', min: -2, max: 1, unit: 'oct', confidence: 'confirmed' }),
  p({ id: 'osc_interval', label: 'OSC2 Interval', tab: 'OSC', group: 'OSC2 Source', offset: 18, size: 1, type: 'int8', min: -12, max: 12, unit: 'st', confidence: X }),
  p({ id: 'osc_detune', label: 'OSC2 Detune', tab: 'OSC', group: 'OSC2 Source', offset: 19, size: 1, type: 'int8', min: -50, max: 50, unit: 'cent', confidence: 'confirmed' }),
  p({ id: 'osc_delay', label: 'Delay Start', tab: 'OSC', group: 'OSC2 Source', offset: 20, size: 1, type: 'uint8', min: 0, max: 99, confidence: X }),
];

const programPitch: ParamDef[] = [
  // Pitch EG group (21..28)
  p({ id: 'pitch_eg_start', label: 'Pitch EG Start Level', tab: 'Pitch', group: 'Pitch EG', offset: 21, size: 1, type: 'int8', min: -99, max: 99, confidence: X }),
  p({ id: 'pitch_eg_attack_time', label: 'Pitch EG Attack Time', tab: 'Pitch', group: 'Pitch EG', offset: 22, size: 1, type: 'uint8', min: 0, max: 99, confidence: X }),
  p({ id: 'pitch_eg_attack_level', label: 'Pitch EG Attack Level', tab: 'Pitch', group: 'Pitch EG', offset: 23, size: 1, type: 'int8', min: -99, max: 99, confidence: X }),
  p({ id: 'pitch_eg_decay_time', label: 'Pitch EG Decay Time', tab: 'Pitch', group: 'Pitch EG', offset: 24, size: 1, type: 'uint8', min: 0, max: 99, confidence: X }),
  p({ id: 'pitch_eg_release_time', label: 'Pitch EG Release Time', tab: 'Pitch', group: 'Pitch EG', offset: 25, size: 1, type: 'uint8', min: 0, max: 99, confidence: X }),
  p({ id: 'pitch_eg_release_level', label: 'Pitch EG Release Level', tab: 'Pitch', group: 'Pitch EG', offset: 26, size: 1, type: 'int8', min: -99, max: 99, confidence: X }),
  p({ id: 'pitch_eg_time_vel', label: 'Pitch EG Time-Vel Sens', tab: 'Pitch', group: 'Pitch EG', offset: 27, size: 1, type: 'int8', min: -99, max: 99, confidence: X }),
  p({ id: 'pitch_eg_level_vel', label: 'Pitch EG Level-Vel Sens', tab: 'Pitch', group: 'Pitch EG', offset: 28, size: 1, type: 'int8', min: -99, max: 99, confidence: X }),
  // Pitch-MG (29..32)
  p({ id: 'pitch_mg_waveform', label: 'Pitch-MG Waveform', tab: 'Pitch', group: 'Pitch MG', offset: 29, size: 1, type: 'enum', min: 0, max: 4, options: mgWaveforms, mask: 0x0f, confidence: X }),
  p({ id: 'pitch_mg_osc1', label: 'Pitch-MG OSC1', tab: 'Pitch', group: 'Pitch MG', offset: 29, size: 1, type: 'bit', mask: 0x20, confidence: X }),
  p({ id: 'pitch_mg_osc2', label: 'Pitch-MG OSC2', tab: 'Pitch', group: 'Pitch MG', offset: 29, size: 1, type: 'bit', mask: 0x40, confidence: X }),
  p({ id: 'pitch_mg_key_sync', label: 'Pitch-MG Key Sync', tab: 'Pitch', group: 'Pitch MG', offset: 29, size: 1, type: 'bit', mask: 0x80, confidence: X }),
  p({ id: 'pitch_mg_frequency', label: 'Pitch-MG Frequency', tab: 'Pitch', group: 'Pitch MG', offset: 30, size: 1, type: 'uint8', min: 0, max: 99, confidence: X }),
  p({ id: 'pitch_mg_delay', label: 'Pitch-MG Delay', tab: 'Pitch', group: 'Pitch MG', offset: 31, size: 1, type: 'uint8', min: 0, max: 99, confidence: X }),
  p({ id: 'pitch_mg_intensity', label: 'Pitch-MG Intensity', tab: 'Pitch', group: 'Pitch MG', offset: 32, size: 1, type: 'uint8', min: 0, max: 99, confidence: X }),
  // AT / JS routing (33..39)
  p({ id: 'at_pitch_bend', label: 'AT → Pitch Bend', tab: 'Pitch', group: 'Aftertouch / Joystick', offset: 33, size: 1, type: 'int8', min: -12, max: 12, unit: 'st', confidence: X }),
  p({ id: 'at_vdf_cutoff', label: 'AT → VDF Cutoff', tab: 'Pitch', group: 'Aftertouch / Joystick', offset: 34, size: 1, type: 'int8', min: -99, max: 99, confidence: X }),
  p({ id: 'at_vdf_mg_int', label: 'AT → VDF MG Intensity', tab: 'Pitch', group: 'Aftertouch / Joystick', offset: 35, size: 1, type: 'uint8', min: 0, max: 99, confidence: X }),
  p({ id: 'at_vda_amp', label: 'AT → VDA Amplitude', tab: 'Pitch', group: 'Aftertouch / Joystick', offset: 36, size: 1, type: 'int8', min: -99, max: 99, confidence: X }),
  p({ id: 'js_pitch_bend', label: 'JS → Pitch Bend', tab: 'Pitch', group: 'Aftertouch / Joystick', offset: 37, size: 1, type: 'int8', min: -12, max: 12, unit: 'st', confidence: X }),
  p({ id: 'js_vdf_cutoff', label: 'JS → VDF Cutoff', tab: 'Pitch', group: 'Aftertouch / Joystick', offset: 38, size: 1, type: 'int8', min: -99, max: 99, confidence: X }),
  p({ id: 'js_vdf_mg_int', label: 'JS → VDF MG Intensity', tab: 'Pitch', group: 'Aftertouch / Joystick', offset: 39, size: 1, type: 'uint8', min: 0, max: 99, confidence: X }),
];

/**
 * One 47-byte oscillator sub-block (+0..+46). `n` is 1 or 2; `base` is 40 (OSC1)
 * or 87 (OSC2). Fields are placed by `base + rel`.
 *
 * VDF Cutoff (+10) lands at offset 50 (OSC1) / 97 (OSC2) — hardware-confirmed.
 */
function oscParams(base: number, n: 1 | 2): ParamDef[] {
  const pre = `osc${n}`;
  const lbl = `OSC${n}`;
  const pitchGroup = `${lbl} Pitch MG`;
  const filterGroup = `${lbl} VDF`;
  const ampGroup = `${lbl} VDA`;
  const cutoffConfidence: Confidence = 'confirmed';
  return [
    // Pitch EG / Pitch-MG (+0..+9)
    p({ id: `${pre}_pitch_eg_int`, label: `${lbl} Pitch EG Intensity`, tab: 'Pitch', group: pitchGroup, offset: base + 0, size: 1, type: 'int8', min: -99, max: 99, confidence: X }),
    p({ id: `${pre}_pmg_waveform`, label: `${lbl} Pitch-MG Waveform`, tab: 'LFO', group: pitchGroup, offset: base + 1, size: 1, type: 'enum', min: 0, max: 4, options: mgWaveforms, mask: 0x0f, confidence: X }),
    p({ id: `${pre}_pmg_key_sync`, label: `${lbl} Pitch-MG Key Sync`, tab: 'LFO', group: pitchGroup, offset: base + 1, size: 1, type: 'bit', mask: 0x80, confidence: X }),
    p({ id: `${pre}_pmg_frequency`, label: `${lbl} Pitch-MG Frequency`, tab: 'LFO', group: pitchGroup, offset: base + 2, size: 1, type: 'uint8', min: 0, max: 99, confidence: X }),
    p({ id: `${pre}_pmg_delay`, label: `${lbl} Pitch-MG Delay`, tab: 'LFO', group: pitchGroup, offset: base + 3, size: 1, type: 'uint8', min: 0, max: 99, confidence: X }),
    p({ id: `${pre}_pmg_fade_in`, label: `${lbl} Pitch-MG Fade-In`, tab: 'LFO', group: pitchGroup, offset: base + 4, size: 1, type: 'uint8', min: 0, max: 99, confidence: X }),
    p({ id: `${pre}_pmg_intensity`, label: `${lbl} Pitch-MG Intensity`, tab: 'LFO', group: pitchGroup, offset: base + 5, size: 1, type: 'uint8', min: 0, max: 99, confidence: X }),
    p({ id: `${pre}_pmg_kbd_track`, label: `${lbl} Pitch-MG Keyboard Track`, tab: 'LFO', group: pitchGroup, offset: base + 6, size: 1, type: 'int8', min: -99, max: 99, confidence: X }),
    p({ id: `${pre}_pmg_at_mod`, label: `${lbl} Pitch-MG AT Mod Int`, tab: 'LFO', group: pitchGroup, offset: base + 7, size: 1, type: 'uint8', min: 0, max: 99, confidence: X }),
    p({ id: `${pre}_pmg_js_mod`, label: `${lbl} Pitch-MG JS Mod Int`, tab: 'LFO', group: pitchGroup, offset: base + 8, size: 1, type: 'uint8', min: 0, max: 99, confidence: X }),
    p({ id: `${pre}_pmg_atjs_assign`, label: `${lbl} AT+JS Freq-Mod Assign`, tab: 'LFO', group: pitchGroup, offset: base + 9, size: 1, type: 'uint8', min: 0, max: 9, confidence: X }),
    // VDF (+10..+24)
    p({ id: `${pre}_vdf_cutoff`, label: `${lbl} VDF Cutoff`, tab: 'Filter', group: filterGroup, offset: base + 10, size: 1, type: 'uint8', min: 0, max: 99, change: n === 1 ? 25 : undefined, confidence: cutoffConfidence }),
    p({ id: `${pre}_vdf_kbd_track_key`, label: `${lbl} VDF Kbd-Track Key`, tab: 'Filter', group: filterGroup, offset: base + 11, size: 1, type: 'uint8', min: 0, max: 127, confidence: X }),
    p({ id: `${pre}_vdf_cutoff_kbd_track`, label: `${lbl} VDF Cutoff Kbd Track`, tab: 'Filter', group: filterGroup, offset: base + 12, size: 1, type: 'int8', min: -99, max: 99, confidence: X }),
    p({ id: `${pre}_vdf_eg_int`, label: `${lbl} VDF EG Intensity`, tab: 'Filter', group: filterGroup, offset: base + 13, size: 1, type: 'int8', min: -99, max: 99, confidence: X }),
    p({ id: `${pre}_vdf_eg_time_kbd`, label: `${lbl} VDF EG Time Kbd Track`, tab: 'Filter', group: filterGroup, offset: base + 14, size: 1, type: 'uint8', min: 0, max: 127, confidence: X }),
    p({ id: `${pre}_vdf_eg_time_vel`, label: `${lbl} VDF EG Time Velocity`, tab: 'Filter', group: filterGroup, offset: base + 15, size: 1, type: 'uint8', min: 0, max: 127, confidence: X }),
    p({ id: `${pre}_vdf_eg_int_vel`, label: `${lbl} VDF EG Intensity Velocity`, tab: 'Filter', group: filterGroup, offset: base + 16, size: 1, type: 'uint8', min: 0, max: 127, confidence: X }),
    p({ id: `${pre}_vdf_eg_attack_time`, label: `${lbl} VDF EG Attack Time`, tab: 'Filter', group: filterGroup, offset: base + 17, size: 1, type: 'uint8', min: 0, max: 99, confidence: X }),
    p({ id: `${pre}_vdf_eg_attack_level`, label: `${lbl} VDF EG Attack Level`, tab: 'Filter', group: filterGroup, offset: base + 18, size: 1, type: 'int8', min: -99, max: 99, confidence: X }),
    p({ id: `${pre}_vdf_eg_decay_time`, label: `${lbl} VDF EG Decay Time`, tab: 'Filter', group: filterGroup, offset: base + 19, size: 1, type: 'uint8', min: 0, max: 99, confidence: X }),
    p({ id: `${pre}_vdf_eg_break_point`, label: `${lbl} VDF EG Break Point`, tab: 'Filter', group: filterGroup, offset: base + 20, size: 1, type: 'int8', min: -99, max: 99, confidence: X }),
    p({ id: `${pre}_vdf_eg_slope_time`, label: `${lbl} VDF EG Slope Time`, tab: 'Filter', group: filterGroup, offset: base + 21, size: 1, type: 'uint8', min: 0, max: 99, confidence: X }),
    p({ id: `${pre}_vdf_eg_sustain_level`, label: `${lbl} VDF EG Sustain Level`, tab: 'Filter', group: filterGroup, offset: base + 22, size: 1, type: 'int8', min: -99, max: 99, confidence: X }),
    p({ id: `${pre}_vdf_eg_release_time`, label: `${lbl} VDF EG Release Time`, tab: 'Filter', group: filterGroup, offset: base + 23, size: 1, type: 'uint8', min: 0, max: 99, confidence: X }),
    p({ id: `${pre}_vdf_eg_release_level`, label: `${lbl} VDF EG Release Level`, tab: 'Filter', group: filterGroup, offset: base + 24, size: 1, type: 'int8', min: -99, max: 99, confidence: X }),
    // VDA (+25..+37)
    p({ id: `${pre}_vda_level`, label: `${lbl} VDA Oscillator Level`, tab: 'Amp', group: ampGroup, offset: base + 25, size: 1, type: 'uint8', min: 0, max: 99, unit: '%', confidence: 'confirmed' }),
    p({ id: `${pre}_vda_kbd_track_key`, label: `${lbl} VDA Kbd-Track Key`, tab: 'Amp', group: ampGroup, offset: base + 26, size: 1, type: 'uint8', min: 0, max: 127, confidence: X }),
    p({ id: `${pre}_vda_amp_kbd_track`, label: `${lbl} VDA Amp Kbd Track`, tab: 'Amp', group: ampGroup, offset: base + 27, size: 1, type: 'int8', min: -99, max: 99, confidence: X }),
    p({ id: `${pre}_vda_amp_vel`, label: `${lbl} VDA Amp Velocity`, tab: 'Amp', group: ampGroup, offset: base + 28, size: 1, type: 'uint8', min: 0, max: 127, confidence: X }),
    p({ id: `${pre}_vda_eg_time_kbd`, label: `${lbl} VDA EG Time Kbd Track`, tab: 'Amp', group: ampGroup, offset: base + 29, size: 1, type: 'uint8', min: 0, max: 127, confidence: X }),
    p({ id: `${pre}_vda_eg_time_vel`, label: `${lbl} VDA EG Time Velocity`, tab: 'Amp', group: ampGroup, offset: base + 30, size: 1, type: 'uint8', min: 0, max: 127, confidence: X }),
    p({ id: `${pre}_vda_eg_attack_time`, label: `${lbl} VDA EG Attack Time`, tab: 'Amp', group: ampGroup, offset: base + 31, size: 1, type: 'uint8', min: 0, max: 99, confidence: 'confirmed' }),
    p({ id: `${pre}_vda_eg_attack_level`, label: `${lbl} VDA EG Attack Level`, tab: 'Amp', group: ampGroup, offset: base + 32, size: 1, type: 'uint8', min: 0, max: 99, confidence: X }),
    p({ id: `${pre}_vda_eg_decay_time`, label: `${lbl} VDA EG Decay Time`, tab: 'Amp', group: ampGroup, offset: base + 33, size: 1, type: 'uint8', min: 0, max: 99, confidence: X }),
    p({ id: `${pre}_vda_eg_break_point`, label: `${lbl} VDA EG Break Point`, tab: 'Amp', group: ampGroup, offset: base + 34, size: 1, type: 'uint8', min: 0, max: 99, confidence: X }),
    p({ id: `${pre}_vda_eg_slope_time`, label: `${lbl} VDA EG Slope Time`, tab: 'Amp', group: ampGroup, offset: base + 35, size: 1, type: 'uint8', min: 0, max: 99, confidence: X }),
    p({ id: `${pre}_vda_eg_sustain_level`, label: `${lbl} VDA EG Sustain Level`, tab: 'Amp', group: ampGroup, offset: base + 36, size: 1, type: 'uint8', min: 0, max: 99, confidence: X }),
    p({ id: `${pre}_vda_eg_release_time`, label: `${lbl} VDA EG Release Time`, tab: 'Amp', group: ampGroup, offset: base + 37, size: 1, type: 'uint8', min: 0, max: 99, confidence: X }),
    // Switches / misc (+38..+46)
    p({ id: `${pre}_feg_kbd_track_sw`, label: `${lbl} FEG Kbd-Track Switch`, tab: 'Filter', group: filterGroup, offset: base + 38, size: 1, type: 'bit', mask: 0x01, confidence: X }),
    p({ id: `${pre}_feg_velocity_sw`, label: `${lbl} FEG Velocity Switch`, tab: 'Filter', group: filterGroup, offset: base + 39, size: 1, type: 'bit', mask: 0x01, confidence: X }),
    p({ id: `${pre}_aeg_kbd_track_sw`, label: `${lbl} AEG Kbd-Track Switch`, tab: 'Amp', group: ampGroup, offset: base + 40, size: 1, type: 'bit', mask: 0x01, confidence: X }),
    p({ id: `${pre}_aeg_velocity_sw`, label: `${lbl} AEG Velocity Switch`, tab: 'Amp', group: ampGroup, offset: base + 41, size: 1, type: 'bit', mask: 0x01, confidence: X }),
    // Factory bytes are 0x99-ish — a packed C/D nibble value, not a 0..99 level. todo.
    p({ id: `${pre}_effect_send`, label: `${lbl} Effect Send C/D Level`, tab: 'Effects', group: `${lbl} Send`, offset: base + 42, size: 1, type: 'uint8', min: 0, max: 255, confidence: T }),
    p({ id: `${pre}_colour_int`, label: `${lbl} Colour (Drive) Intensity`, tab: 'Filter', group: filterGroup, offset: base + 43, size: 1, type: 'uint8', min: 0, max: 99, confidence: X }),
    p({ id: `${pre}_colour_vel`, label: `${lbl} Colour Velocity Sense`, tab: 'Filter', group: filterGroup, offset: base + 44, size: 1, type: 'uint8', min: 0, max: 99, confidence: X }),
    p({ id: `${pre}_kbd_track_mode`, label: `${lbl} Keyboard Track Mode`, tab: 'Filter', group: filterGroup, offset: base + 45, size: 1, type: 'uint8', min: 0, max: 99, confidence: X }),
    p({ id: `${pre}_pan`, label: `${lbl} Pan Pot`, tab: 'Amp', group: ampGroup, offset: base + 46, size: 1, type: 'uint8', min: 0, max: 127, confidence: X }),
  ];
}

/**
 * Program EFFECT block (29 B), base = 135. Effect type bytes are 1..47; routing,
 * Eio and the 8-byte EFFECTOV param unions are layout-dependent and stay 'todo'.
 */
const programEffects: ParamDef[] = [
  p({ id: 'effect1_type', label: 'Effect 1 Type', tab: 'Effects', group: 'Insert FX', offset: PROGRAM_EFFECT_BASE + 0, size: 1, type: 'enum', min: 0, max: 47, options: EFFECT_TYPES, confidence: X }),
  p({ id: 'effect2_type', label: 'Effect 2 Type', tab: 'Effects', group: 'Insert FX', offset: PROGRAM_EFFECT_BASE + 1, size: 1, type: 'enum', min: 0, max: 47, options: EFFECT_TYPES, confidence: X }),
  p({ id: 'effect1_l_routing', label: 'Effect1 L Routing', tab: 'Effects', group: 'Routing', offset: PROGRAM_EFFECT_BASE + 2, size: 1, type: 'uint8', min: 0, max: 127, confidence: T }),
  p({ id: 'effect1_r_routing', label: 'Effect1 R Routing', tab: 'Effects', group: 'Routing', offset: PROGRAM_EFFECT_BASE + 3, size: 1, type: 'uint8', min: 0, max: 127, confidence: T }),
  p({ id: 'effect2_l_routing', label: 'Effect2 L Routing', tab: 'Effects', group: 'Routing', offset: PROGRAM_EFFECT_BASE + 4, size: 1, type: 'uint8', min: 0, max: 127, confidence: T }),
  p({ id: 'effect2_r_routing', label: 'Effect2 R Routing', tab: 'Effects', group: 'Routing', offset: PROGRAM_EFFECT_BASE + 5, size: 1, type: 'uint8', min: 0, max: 127, confidence: T }),
  p({ id: 'output3_pan', label: 'Output 3 Pan', tab: 'Effects', group: 'Routing', offset: PROGRAM_EFFECT_BASE + 6, size: 1, type: 'uint8', min: 0, max: 127, confidence: T }),
  p({ id: 'output4_pan', label: 'Output 4 Pan', tab: 'Effects', group: 'Routing', offset: PROGRAM_EFFECT_BASE + 7, size: 1, type: 'uint8', min: 0, max: 127, confidence: T }),
  p({ id: 'eio_flags', label: 'Eio (Placement/Routing)', tab: 'Effects', group: 'Routing', offset: PROGRAM_EFFECT_BASE + 8, size: 1, type: 'uint8', min: 0, max: 127, confidence: T }),
  // Effect1 params union (144..151) + dyn-mod (152..153)
  p({ id: 'effect1_params', label: 'Effect 1 Params (union)', tab: 'Effects', group: 'Effect 1', offset: PROGRAM_EFFECT_BASE + 9, size: 8, type: 'uint8', confidence: T }),
  p({ id: 'effect1_dynmod_source', label: 'Effect 1 Dyn-Mod Source', tab: 'Effects', group: 'Effect 1', offset: PROGRAM_EFFECT_BASE + 17, size: 1, type: 'uint8', min: 0, max: 127, confidence: T }),
  p({ id: 'effect1_dynmod_amount', label: 'Effect 1 Dyn-Mod Amount', tab: 'Effects', group: 'Effect 1', offset: PROGRAM_EFFECT_BASE + 18, size: 1, type: 'int8', min: -99, max: 99, confidence: T }),
  // Effect2 params union (154..161) + dyn-mod (162..163)
  p({ id: 'effect2_params', label: 'Effect 2 Params (union)', tab: 'Effects', group: 'Effect 2', offset: PROGRAM_EFFECT_BASE + 19, size: 8, type: 'uint8', confidence: T }),
  p({ id: 'effect2_dynmod_source', label: 'Effect 2 Dyn-Mod Source', tab: 'Effects', group: 'Effect 2', offset: PROGRAM_EFFECT_BASE + 27, size: 1, type: 'uint8', min: 0, max: 127, confidence: T }),
  p({ id: 'effect2_dynmod_amount', label: 'Effect 2 Dyn-Mod Amount', tab: 'Effects', group: 'Effect 2', offset: PROGRAM_EFFECT_BASE + 28, size: 1, type: 'int8', min: -99, max: 99, confidence: T }),
];

/**
 * Complete Program parameter map: header + both 47-byte oscillator sub-blocks
 * + effect block. Offsets are data; never duplicate them elsewhere.
 */
export const PROGRAM_PARAMS: ParamDef[] = [
  ...programGeneral,
  ...programOsc,
  ...programPitch,
  ...oscParams(PROGRAM_OSC1_BASE, 1),
  ...oscParams(PROGRAM_OSC2_BASE, 2),
  ...programEffects,
];

// ---------------------------------------------------------------------------
// COMBINATION (136 B) = name(0..9) + filler(10) + EFFECT(11..39)
//                       + 8 x TIMBRE(40..135, 12 B each)
// ---------------------------------------------------------------------------

const COMBI_EFFECT_BASE = 11;
const COMBI_TIMBRE_BASE = 40;

const combiGeneral: ParamDef[] = [
  p({ id: 'name', label: 'Combination Name', tab: 'General', group: 'Identity', offset: 0, size: 10, type: 'name', confidence: 'confirmed' }),
  // EFFECT block (same 29-byte struct EFFECT), base = 11
  p({ id: 'effect1_type', label: 'Effect 1 Type', tab: 'Effects', group: 'Insert FX', offset: COMBI_EFFECT_BASE + 0, size: 1, type: 'enum', min: 0, max: 47, options: EFFECT_TYPES, confidence: X }),
  p({ id: 'effect2_type', label: 'Effect 2 Type', tab: 'Effects', group: 'Insert FX', offset: COMBI_EFFECT_BASE + 1, size: 1, type: 'enum', min: 0, max: 47, options: EFFECT_TYPES, confidence: X }),
  p({ id: 'effect1_l_routing', label: 'Effect1 L Routing', tab: 'Effects', group: 'Routing', offset: COMBI_EFFECT_BASE + 2, size: 1, type: 'uint8', min: 0, max: 127, confidence: T }),
  p({ id: 'effect1_r_routing', label: 'Effect1 R Routing', tab: 'Effects', group: 'Routing', offset: COMBI_EFFECT_BASE + 3, size: 1, type: 'uint8', min: 0, max: 127, confidence: T }),
  p({ id: 'effect2_l_routing', label: 'Effect2 L Routing', tab: 'Effects', group: 'Routing', offset: COMBI_EFFECT_BASE + 4, size: 1, type: 'uint8', min: 0, max: 127, confidence: T }),
  p({ id: 'effect2_r_routing', label: 'Effect2 R Routing', tab: 'Effects', group: 'Routing', offset: COMBI_EFFECT_BASE + 5, size: 1, type: 'uint8', min: 0, max: 127, confidence: T }),
  p({ id: 'output3_pan', label: 'Output 3 Pan', tab: 'Effects', group: 'Routing', offset: COMBI_EFFECT_BASE + 6, size: 1, type: 'uint8', min: 0, max: 127, confidence: T }),
  p({ id: 'output4_pan', label: 'Output 4 Pan', tab: 'Effects', group: 'Routing', offset: COMBI_EFFECT_BASE + 7, size: 1, type: 'uint8', min: 0, max: 127, confidence: T }),
  p({ id: 'eio_flags', label: 'Eio (Placement/Routing)', tab: 'Effects', group: 'Routing', offset: COMBI_EFFECT_BASE + 8, size: 1, type: 'uint8', min: 0, max: 127, confidence: T }),
  p({ id: 'effect1_params', label: 'Effect 1 Params (union)', tab: 'Effects', group: 'Effect 1', offset: COMBI_EFFECT_BASE + 9, size: 8, type: 'uint8', confidence: T }),
  p({ id: 'effect1_dynmod_source', label: 'Effect 1 Dyn-Mod Source', tab: 'Effects', group: 'Effect 1', offset: COMBI_EFFECT_BASE + 17, size: 1, type: 'uint8', min: 0, max: 127, confidence: T }),
  p({ id: 'effect1_dynmod_amount', label: 'Effect 1 Dyn-Mod Amount', tab: 'Effects', group: 'Effect 1', offset: COMBI_EFFECT_BASE + 18, size: 1, type: 'int8', min: -99, max: 99, confidence: T }),
  p({ id: 'effect2_params', label: 'Effect 2 Params (union)', tab: 'Effects', group: 'Effect 2', offset: COMBI_EFFECT_BASE + 19, size: 8, type: 'uint8', confidence: T }),
  p({ id: 'effect2_dynmod_source', label: 'Effect 2 Dyn-Mod Source', tab: 'Effects', group: 'Effect 2', offset: COMBI_EFFECT_BASE + 27, size: 1, type: 'uint8', min: 0, max: 127, confidence: T }),
  p({ id: 'effect2_dynmod_amount', label: 'Effect 2 Dyn-Mod Amount', tab: 'Effects', group: 'Effect 2', offset: COMBI_EFFECT_BASE + 28, size: 1, type: 'int8', min: -99, max: 99, confidence: T }),
];

/**
 * One 12-byte timbre (TIMBRE +0..+11). `t` is 0..7; base = 40 + t*12.
 */
function timbreParams(t: number): ParamDef[] {
  const base = COMBI_TIMBRE_BASE + t * 12;
  const n = t + 1;
  const label = `Timbre ${n}`;
  return [
    p({ id: `t${n}_program`, label: `${label} Program`, tab: 'Timbres', group: label, offset: base + 0, size: 1, type: 'uint8', min: 0, max: 199, confidence: X }),
    p({ id: `t${n}_level`, label: `${label} Output Level`, tab: 'Timbres', group: label, offset: base + 1, size: 1, type: 'uint8', min: 0, max: 127, confidence: X }),
    p({ id: `t${n}_transpose`, label: `${label} Transpose`, tab: 'Timbres', group: label, offset: base + 2, size: 1, type: 'int8', min: -99, max: 99, unit: 'st', confidence: X }),
    p({ id: `t${n}_detune`, label: `${label} Detune`, tab: 'Timbres', group: label, offset: base + 3, size: 1, type: 'int8', min: -99, max: 99, unit: 'cent', confidence: X }),
    p({ id: `t${n}_pan`, label: `${label} A/B Pan`, tab: 'Timbres', group: label, offset: base + 4, size: 1, type: 'uint8', min: 0, max: 127, confidence: X }),
    // Factory bytes ~0xAA — packed C/D send nibbles, not a 0..99 level. todo.
    p({ id: `t${n}_send`, label: `${label} Effect C/D Send`, tab: 'Effects', group: label, offset: base + 5, size: 1, type: 'uint8', min: 0, max: 255, confidence: T }),
    p({ id: `t${n}_key_low`, label: `${label} Key Window Top`, tab: 'Zones', group: label, offset: base + 6, size: 1, type: 'uint8', min: 0, max: 127, confidence: X }),
    p({ id: `t${n}_key_high`, label: `${label} Key Window Bottom`, tab: 'Zones', group: label, offset: base + 7, size: 1, type: 'uint8', min: 0, max: 127, confidence: X }),
    p({ id: `t${n}_vel_top`, label: `${label} Velocity Window Top`, tab: 'Zones', group: label, offset: base + 8, size: 1, type: 'uint8', min: 0, max: 127, confidence: X }),
    p({ id: `t${n}_vel_bottom`, label: `${label} Velocity Window Bottom`, tab: 'Zones', group: label, offset: base + 9, size: 1, type: 'uint8', min: 0, max: 127, confidence: X }),
    p({ id: `t${n}_control_filter`, label: `${label} Control Filter`, tab: 'Timbres', group: label, offset: base + 10, size: 1, type: 'uint8', min: 0, max: 255, confidence: T }),
    p({ id: `t${n}_channel_mode`, label: `${label} Channel / Mode`, tab: 'Timbres', group: label, offset: base + 11, size: 1, type: 'uint8', min: 0, max: 255, confidence: T }),
  ];
}

/**
 * Complete Combination parameter map: name + effect block + 8 timbres.
 */
export const COMBI_PARAMS: ParamDef[] = [
  ...combiGeneral,
  ...Array.from({ length: 8 }, (_, i) => timbreParams(i)).flat(),
];
