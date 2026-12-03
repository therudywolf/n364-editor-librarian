import { describe, it, expect } from 'vitest';
import { SysExAssembler } from '../src/main/midi/sysexAssembler';

// A representative Korg N264/N364 frame header: F0 42 3<n> 35 <func> ... F7.
// Body contents are irrelevant to framing; we only care about F0..F7 boundaries.
const frameA = [0xf0, 0x42, 0x30, 0x35, 0x4c, 0x01, 0x02, 0x03, 0xf7];
const frameB = [0xf0, 0x42, 0x30, 0x35, 0x4d, 0x0a, 0x0b, 0xf7];

describe('SysExAssembler', () => {
  it('(1) emits a single complete message delivered in one push', () => {
    const asm = new SysExAssembler();
    const out = asm.push(frameA.slice());
    expect(out).toEqual([frameA]);
  });

  it('(2) reassembles a message split across 3 pushes', () => {
    const asm = new SysExAssembler();
    // Split frameA into three contiguous chunks.
    const c1 = frameA.slice(0, 3);
    const c2 = frameA.slice(3, 6);
    const c3 = frameA.slice(6);

    expect(asm.push(c1)).toEqual([]);
    expect(asm.push(c2)).toEqual([]);
    expect(asm.push(c3)).toEqual([frameA]);
  });

  it('(3) emits BOTH complete messages when two arrive in one push', () => {
    const asm = new SysExAssembler();
    const out = asm.push([...frameA, ...frameB]);
    expect(out).toEqual([frameA, frameB]);
  });

  it('(4) handles a fragment-end F7 followed by the start of a new message in the same push', () => {
    const asm = new SysExAssembler();
    // First, the tail of a frame split arrives across two pushes; the second
    // push closes frameA's F7 and then immediately begins frameB.
    const head = frameA.slice(0, 5);
    const tailPlusNext = [...frameA.slice(5), ...frameB];

    expect(asm.push(head)).toEqual([]);
    const out = asm.push(tailPlusNext);
    expect(out).toEqual([frameA, frameB]);
  });

  it('(5) ignores interleaved non-sysex bytes around and between frames', () => {
    const asm = new SysExAssembler();
    // Stray running-status / channel-voice bytes before, between, and after.
    const stray1 = [0x90, 0x40, 0x7f]; // note-on, ignored (before any F0)
    const stray2 = [0xb0, 0x07, 0x64]; // CC, ignored (between frames)
    const stray3 = [0x80, 0x40, 0x00]; // note-off, ignored (trailing)

    const out = asm.push([...stray1, ...frameA, ...stray2, ...frameB, ...stray3]);
    expect(out).toEqual([frameA, frameB]);
  });

  it('(6) returns nothing for empty input', () => {
    const asm = new SysExAssembler();
    expect(asm.push([])).toEqual([]);
  });

  it('reset() drops a partially-buffered frame', () => {
    const asm = new SysExAssembler();
    expect(asm.push(frameA.slice(0, 4))).toEqual([]); // start buffering, no F7
    asm.reset();
    // After reset the leftover prefix is gone; a fresh complete frame still works.
    expect(asm.push(frameB.slice())).toEqual([frameB]);
  });
});
