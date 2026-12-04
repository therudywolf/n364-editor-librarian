import { describe, expect, it } from 'vitest';
import { buildAllData, GLOBAL_SECTION_SIZE } from '../src/shared/korg/allData';
import { Func } from '../src/shared/korg/constants';
import { initCombi, initProgram } from '../src/shared/korg/patchGen';
import { parseSyx } from '../src/shared/library/syxFile';
import { upsertDumps } from '../src/shared/library/library';

function allDataFrame(): Uint8Array {
  const programs = Array.from({ length: 200 }, (_, i) => initProgram(`P${i}`, i));
  const combinations = Array.from({ length: 200 }, (_, i) => initCombi(`C${i}`, i));
  return buildAllData({
    globalRaw: new Uint8Array(GLOBAL_SECTION_SIZE),
    combinations,
    programs,
    trailingRaw: new Uint8Array(0),
  });
}

describe('dump list for the inspector', () => {
  it('an All-Data frame yields one dump with a section summary', () => {
    const dumps = parseSyx(allDataFrame(), 'device');
    expect(dumps).toHaveLength(1);
    expect(dumps[0].func).toBe(Func.ALL_DATA_DUMP);
    expect(dumps[0].diagnostics[0].code).toBe('alldata-sections');
  });

  it('upsertDumps adds a new dump and replaces one with the same source and func', () => {
    const first = parseSyx(allDataFrame(), 'device');
    const once = upsertDumps([], first);
    expect(once).toHaveLength(1);
    const twice = upsertDumps(once, parseSyx(allDataFrame(), 'device'));
    expect(twice).toHaveLength(1);
    expect(twice[0]).not.toBe(first[0]);
    const other = upsertDumps(twice, parseSyx(allDataFrame(), 'file.syx'));
    expect(other).toHaveLength(2);
    expect(once).toHaveLength(1);
  });
});
