import { describe, it, expect } from 'vitest';
import {
  buildFrame,
  parseFrame,
  isKorgN364,
  buildParamChange,
  buildModeChange,
  splitSysEx,
} from '../src/shared/korg/sysex';
import { Func, Mode } from '../src/shared/korg/constants';
import { packKorg } from '../src/shared/korg/packing';
import { encodeName } from '../src/shared/korg/text';
import { parseSyx } from '../src/shared/library/syxFile';
import { COMBI_SIZE, PROGRAM_SIZE } from '../src/shared/korg/paramMap';

describe('SysEx framing', () => {
  it('builds and parses a frame round-trip', () => {
    const body = [0x01, 0x02, 0x03];
    const msg = buildFrame(Func.PROGRAM_PARAM_DUMP, body, 0);
    expect(isKorgN364(msg)).toBe(true);
    const frame = parseFrame(msg);
    expect(frame).not.toBeNull();
    expect(frame!.func).toBe(0x4c);
    expect(frame!.globalChannel).toBe(0);
    expect([...frame!.body]).toEqual(body);
  });

  it('encodes the global channel in the format byte', () => {
    const msg = buildFrame(Func.COMBI_PARAM_DUMP, [], 9);
    expect(msg[2]).toBe(0x39);
    expect(parseFrame(msg)!.globalChannel).toBe(9);
  });

  it('rejects non-Korg messages', () => {
    expect(isKorgN364(Uint8Array.from([0xf0, 0x43, 0x30, 0x35, 0x4c, 0xf7]))).toBe(false);
    expect(isKorgN364(Uint8Array.from([0xf0, 0x42, 0x30, 0x36, 0x4c, 0xf7]))).toBe(false);
  });

  it('encodes a parameter change as 14-bit little-endian pairs', () => {
    const msg = buildParamChange(0x1f, 50, 0);
    expect([...msg]).toEqual([0xf0, 0x42, 0x30, 0x35, 0x41, 0x1f, 0x00, 0x32, 0x00, 0xf7]);
  });

  it('builds a mode change', () => {
    const msg = buildModeChange(Mode.PROGRAM, 0);
    expect([...msg]).toEqual([0xf0, 0x42, 0x30, 0x35, 0x4e, 0x02, 0x00, 0xf7]);
  });

  it('splits concatenated messages', () => {
    const a = buildFrame(Func.PROGRAM_PARAM_DUMP, [1], 0);
    const b = buildModeChange(Mode.GLOBAL, 0);
    const merged = Uint8Array.from([...a, ...b]);
    const parts = splitSysEx(merged);
    expect(parts.length).toBe(2);
    expect([...parts[0]]).toEqual([...a]);
    expect([...parts[1]]).toEqual([...b]);
  });
});

describe('Program dump pipeline', () => {
  it('round-trips a named program through pack -> frame -> parseSyx', () => {
    const raw = new Uint8Array(PROGRAM_SIZE);
    raw.set(encodeName('TestProg', 10), 0);
    const msg = buildFrame(Func.PROGRAM_PARAM_DUMP, packKorg(raw), 0);

    const dumps = parseSyx(msg, 'unit-test');
    expect(dumps.length).toBe(1);
    expect(dumps[0].kind).toBe('program');
    expect(dumps[0].patches.length).toBe(1);
    expect(dumps[0].patches[0].name).toBe('TestProg');
  });

  it('skips the bank dump body header before unpacking real-style Program dumps', () => {
    const raw = new Uint8Array(PROGRAM_SIZE * 2);
    raw.set(encodeName('Hyper:Wave', 10), 0);
    raw.set(encodeName('N264 Piano', 10), PROGRAM_SIZE);
    const msg = buildFrame(Func.PROGRAM_PARAM_DUMP, [0x00, ...packKorg(raw)], 0);

    const dumps = parseSyx(msg, 'real-style');
    expect(dumps[0].raw.length).toBe(PROGRAM_SIZE * 2);
    expect(dumps[0].patches.map((p) => p.name)).toEqual(['Hyper:Wave', 'N264 Piano']);
    expect(dumps[0].diagnostics.some((d) => d.code === 'packed-body-header')).toBe(true);
  });

  it('skips the bank dump body header before unpacking real-style Combination dumps', () => {
    const raw = new Uint8Array(COMBI_SIZE * 2);
    raw.set(encodeName('FirstLight', 10), 0);
    raw.set(encodeName('Grinding B', 10), COMBI_SIZE);
    const msg = buildFrame(Func.COMBI_PARAM_DUMP, [0x00, ...packKorg(raw)], 0);

    const dumps = parseSyx(msg, 'real-style');
    expect(dumps[0].raw.length).toBe(COMBI_SIZE * 2);
    expect(dumps[0].patches.map((p) => p.name)).toEqual(['FirstLight', 'Grinding B']);
    expect(dumps[0].diagnostics.some((d) => d.code === 'packed-body-header')).toBe(true);
  });
});
