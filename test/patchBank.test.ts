import { describe, expect, it } from 'vitest';
import { buildBankDump } from '../src/shared/korg/patchBank';
import { PROGRAM_SIZE, COMBI_SIZE } from '../src/shared/korg/paramMap';
import { parseSyx } from '../src/shared/library/syxFile';
import { encodeName } from '../src/shared/korg/text';
import type { Patch } from '../src/shared/korg/model';

function patch(kind: 'program' | 'combination', index: number, size: number, name: string): Patch {
  const raw = new Uint8Array(size);
  raw.set(encodeName(name, 10), 0);
  return { kind, index, name, raw };
}

describe('patch bank rebuilding', () => {
  it('rebuilds an edited Program bank dump that parses back to patches', () => {
    const msg = buildBankDump('programs', [
      patch('program', 0, PROGRAM_SIZE, 'Alpha'),
      patch('program', 1, PROGRAM_SIZE, 'Beta'),
    ]);
    const dumps = parseSyx(msg, 'rebuilt');
    expect(dumps).toHaveLength(1);
    expect(dumps[0].patches.map((p) => p.name)).toEqual(['Alpha', 'Beta']);
  });

  it('rebuilds an edited Combination bank dump that parses back to patches', () => {
    const msg = buildBankDump('combinations', [
      patch('combination', 0, COMBI_SIZE, 'Stack'),
      patch('combination', 1, COMBI_SIZE, 'Split'),
    ]);
    const dumps = parseSyx(msg, 'rebuilt');
    expect(dumps).toHaveLength(1);
    expect(dumps[0].patches.map((p) => p.name)).toEqual(['Stack', 'Split']);
  });
});
