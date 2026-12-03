import { describe, it, expect } from 'vitest';
import { initProgram, initCombi, randomizePatch } from '../src/shared/korg/patchGen';
import { PROGRAM_PARAMS, PROGRAM_SIZE, COMBI_SIZE } from '../src/shared/korg/paramMap';
import { readParam } from '../src/shared/korg/paramValue';
import { buildBankDump } from '../src/shared/korg/patchBank';
import { buildExl } from '../src/shared/library/exl';
import { parseContainer } from '../src/shared/library/pcgFile';
import { exportNameList } from '../src/shared/library/nameList';

// Deterministic LCG so randomize is reproducible in tests.
function lcg(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 0xffffffff;
  };
}

describe('patch generators', () => {
  it('initProgram / initCombi produce correctly sized, named init patches', () => {
    const prog = initProgram('Lead 1');
    expect(prog.raw.length).toBe(PROGRAM_SIZE);
    expect(prog.name).toBe('Lead 1');
    expect(readParam(prog.raw, PROGRAM_PARAMS.find((d) => d.id === 'name')!)).toBe('Lead 1');
    expect(prog.dirty).toBe(true);

    const combi = initCombi('Split A');
    expect(combi.raw.length).toBe(COMBI_SIZE);
    expect(combi.name).toBe('Split A');
  });

  it('randomizePatch keeps the name, mutates bytes, and stays in range', () => {
    const base = initProgram('Keep Me');
    const rnd = randomizePatch(base, lcg(42));
    expect(rnd.name).toBe('Keep Me'); // name untouched
    expect(rnd.raw).not.toEqual(base.raw); // something changed
    // every non-todo numeric param decodes within its declared range
    for (const def of PROGRAM_PARAMS) {
      if (def.type === 'name' || def.type === 'bit' || def.confidence === 'todo' || def.size > 1) continue;
      const v = readParam(rnd.raw, def);
      if (typeof v !== 'number') continue;
      const min = def.min ?? 0;
      const max = def.type === 'enum' ? (def.options?.length ?? 1) - 1 : def.max ?? 99;
      expect(v, def.id).toBeGreaterThanOrEqual(min);
      expect(v, def.id).toBeLessThanOrEqual(max);
    }
  });
});

describe('exporters', () => {
  it('buildExl wraps SysEx and round-trips through parseContainer', () => {
    const msg = buildBankDump('programs', [initProgram('ExlTest')]);
    const exl = buildExl(msg);
    expect([...exl.subarray(0, 5)]).toEqual([0x4b, 0x4f, 0x52, 0x47, 0x35]); // KORG5
    const dumps = parseContainer(exl, 'test.exl');
    const prog = dumps.find((d) => d.kind === 'program');
    expect(prog!.patches[0].name).toBe('ExlTest');
  });

  it('exportNameList emits CSV with bank/slot locations', () => {
    const programs = [initProgram('First'), initProgram('Second')];
    const csv = exportNameList(programs, []);
    const lines = csv.trim().split('\n');
    expect(lines[0]).toBe('type,location,index,name');
    expect(lines[1]).toContain('program,A00,0,"First"');
    expect(lines[2]).toContain('program,A01,1,"Second"');
  });
});
