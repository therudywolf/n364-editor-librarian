import { describe, expect, it } from 'vitest';
import { Func } from '../src/shared/korg/constants';
import { PROGRAM_SIZE } from '../src/shared/korg/paramMap';
import { packKorg } from '../src/shared/korg/packing';
import { buildFrame } from '../src/shared/korg/sysex';
import { parseSyx } from '../src/shared/library/syxFile';

describe('SysEx diagnostics', () => {
  it('reports fixed-stride parsing confidence', () => {
    const raw = new Uint8Array(PROGRAM_SIZE);
    const msg = buildFrame(Func.PROGRAM_PARAM_DUMP, packKorg(raw));
    const dump = parseSyx(msg, 'diagnostics')[0];
    expect(dump.diagnostics.some((d) => d.code === 'stride-crossref')).toBe(true);
    expect(dump.checksum.confidence).toBeDefined();
  });

  it('warns when unpacked program data has trailing bytes', () => {
    const raw = new Uint8Array(PROGRAM_SIZE + 1);
    const msg = buildFrame(Func.PROGRAM_PARAM_DUMP, packKorg(raw));
    const dump = parseSyx(msg, 'diagnostics')[0];
    expect(dump.diagnostics.some((d) => d.code === 'stride-remainder')).toBe(true);
  });
});
