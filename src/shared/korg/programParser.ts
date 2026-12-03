/** Slice an unpacked Program-bank payload into individual programs. */

import { decodeName } from './text';
import { PROGRAM_SIZE, PROGRAM_NAME_OFFSET, PROGRAM_NAME_LENGTH } from './paramMap';
import type { Patch } from './model';

/**
 * NOTE: the precise header/trailer around the program array (and the exact block
 * stride) on the N264/N364 is TO CONFIRM. This uses a fixed stride (PROGRAM_SIZE)
 * and is best-effort until validated with real dumps in test/fixtures.
 */
export function parsePrograms(raw: Uint8Array, count?: number): Patch[] {
  const patches: Patch[] = [];
  const n = count ?? Math.floor(raw.length / PROGRAM_SIZE);
  for (let i = 0; i < n; i++) {
    const start = i * PROGRAM_SIZE;
    const block = raw.slice(start, start + PROGRAM_SIZE);
    if (block.length < PROGRAM_NAME_OFFSET + PROGRAM_NAME_LENGTH) break;
    patches.push({
      kind: 'program',
      index: i,
      name: decodeName(block, PROGRAM_NAME_OFFSET, PROGRAM_NAME_LENGTH),
      raw: block,
      originalRaw: block.slice(),
    });
  }
  return patches;
}
