import type { ParamDef } from './paramMap';
import { decodeName, encodeName } from './text';

export type ParamValue = string | number | boolean;

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/** True when the field's bytes fully fit inside the buffer. */
function inBounds(raw: Uint8Array, def: ParamDef): boolean {
  return def.offset >= 0 && def.offset + def.size <= raw.length;
}

/**
 * Read a signed two's-complement byte. Measured hardware encoding for bipolar
 * params: -2..+1 stored as {254,255,0,1}; -99..+99 as 0..99 and 157..255.
 */
function readInt8(raw: Uint8Array, def: ParamDef): number {
  const b = raw[def.offset] ?? 0;
  return b > 127 ? b - 256 : b;
}

/** Read an unsigned byte (uint8 / enum). */
function readUint8(raw: Uint8Array, def: ParamDef): number {
  return raw[def.offset] ?? 0;
}

/** Number of low zero bits in a mask (e.g. 0x0f -> 0, 0xf0 -> 4). */
function maskShift(mask: number): number {
  if (mask === 0) return 0;
  let s = 0;
  let m = mask;
  while ((m & 1) === 0) {
    m >>= 1;
    s++;
  }
  return s;
}

/** Read an unsigned 16-bit value honouring byteOrder (lsb default). */
function readUint16(raw: Uint8Array, def: ParamDef): number {
  const a = raw[def.offset] ?? 0;
  const b = raw[def.offset + 1] ?? 0;
  return def.byteOrder === 'msb' ? (a << 8) | b : a | (b << 8);
}

export function readParam(raw: Uint8Array, def: ParamDef): ParamValue {
  if (def.type === 'name') {
    if (!inBounds(raw, def)) return '';
    return decodeName(raw, def.offset, def.size);
  }
  if (def.type === 'bit') {
    if (!inBounds(raw, def)) return false;
    return Boolean((raw[def.offset] ?? 0) & (def.mask ?? 0x01));
  }
  if (!inBounds(raw, def)) return 0;
  switch (def.type) {
    case 'int8':
      return readInt8(raw, def);
    case 'uint16':
      return readUint16(raw, def);
    case 'enum': {
      const stored = readUint8(raw, def);
      // A masked enum lives in a packed byte (e.g. waveform = low nibble, other
      // bits are separate bit-fields): extract just the masked field.
      if (def.mask !== undefined) return (stored & def.mask) >> maskShift(def.mask);
      return stored - (def.valueBase ?? 0);
    }
    case 'uint8':
    default: {
      const stored = readUint8(raw, def);
      // Backward-compat: non-int8 numeric defs may still carry valueBase.
      return stored - (def.valueBase ?? 0);
    }
  }
}

export function writeParam(raw: Uint8Array, def: ParamDef, value: ParamValue): Uint8Array {
  const next = raw.slice();
  // Out-of-range writes are skipped: never throw, never grow the array.
  if (!inBounds(next, def)) return next;

  if (def.type === 'name') {
    next.set(encodeName(String(value), def.size), def.offset);
    return next;
  }
  if (def.type === 'bit') {
    const mask = def.mask ?? 0x01;
    next[def.offset] = value
      ? (next[def.offset] ?? 0) | mask
      : (next[def.offset] ?? 0) & ~mask;
    return next;
  }

  if (def.type === 'int8') {
    // SIGNED two's-complement. Ignore valueBase entirely.
    const min = def.min ?? -128;
    const max = def.max ?? 127;
    const v = clamp(Math.round(Number(value)), min, max);
    next[def.offset] = (v < 0 ? v + 256 : v) & 0xff;
    return next;
  }

  if (def.type === 'uint16') {
    const min = def.min ?? 0;
    const max = def.max ?? 65535;
    const logical = clamp(Math.round(Number(value)), min, max);
    // Backward-compat valueBase for non-int8 numeric types.
    const stored = clamp(logical + (def.valueBase ?? 0), 0, 65535);
    if (def.byteOrder === 'msb') {
      next[def.offset] = (stored >> 8) & 0xff;
      next[def.offset + 1] = stored & 0xff;
    } else {
      next[def.offset] = stored & 0xff;
      next[def.offset + 1] = (stored >> 8) & 0xff;
    }
    return next;
  }

  // Masked enum: write just the masked field, preserving the other packed bits.
  if (def.type === 'enum' && def.mask !== undefined) {
    const shift = maskShift(def.mask);
    const fieldMax = (def.options?.length ?? (def.mask >> shift) + 1) - 1;
    const v = clamp(Math.round(Number(value)), def.min ?? 0, fieldMax);
    next[def.offset] = ((next[def.offset] ?? 0) & ~def.mask) | ((v << shift) & def.mask);
    return next;
  }

  // uint8 / enum: unsigned byte.
  const min = def.min ?? 0;
  const max = def.max ?? 255;
  const logical = clamp(Math.round(Number(value)), min, max);
  // Backward-compat valueBase for non-int8 numeric types.
  const stored = clamp(logical + (def.valueBase ?? 0), 0, 255);
  next[def.offset] = stored & 0xff;
  return next;
}

export function formatParamValue(value: ParamValue, def: ParamDef): string {
  if (def.type === 'bit') return value ? 'On' : 'Off';
  if (def.type === 'enum' && typeof value === 'number') return def.options?.[value] ?? String(value);
  if (def.type === 'int8' && typeof value === 'number') {
    const signed = value > 0 ? `+${value}` : `${value}`;
    return `${signed}${def.unit ? ` ${def.unit}` : ''}`;
  }
  return `${value}${def.unit ? ` ${def.unit}` : ''}`;
}

export function groupParams(defs: ParamDef[], tab: string): Map<string, ParamDef[]> {
  const groups = new Map<string, ParamDef[]>();
  for (const def of defs.filter((d) => d.tab === tab)) {
    const group = groups.get(def.group) ?? [];
    group.push(def);
    groups.set(def.group, group);
  }
  return groups;
}

export function tabsForParams(defs: ParamDef[]): string[] {
  return [...new Set(defs.map((def) => def.tab))];
}
