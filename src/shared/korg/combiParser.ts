/** Slice an unpacked Combination-bank payload into individual combinations. */

import { decodeName } from './text';
import { COMBI_SIZE, COMBI_NAME_OFFSET, COMBI_NAME_LENGTH } from './paramMap';
import type { Patch } from './model';

/**
 * NOTE: combination block stride and surrounding header are TO CONFIRM for the
 * N264/N364. Best-effort fixed-stride slicing until validated with real dumps.
 */
export function parseCombinations(raw: Uint8Array, count?: number): Patch[] {
  const patches: Patch[] = [];
  const n = count ?? Math.floor(raw.length / COMBI_SIZE);
  for (let i = 0; i < n; i++) {
    const start = i * COMBI_SIZE;
    const block = raw.slice(start, start + COMBI_SIZE);
    if (block.length < COMBI_NAME_OFFSET + COMBI_NAME_LENGTH) break;
    patches.push({
      kind: 'combination',
      index: i,
      name: decodeName(block, COMBI_NAME_OFFSET, COMBI_NAME_LENGTH),
      raw: block,
      originalRaw: block.slice(),
    });
  }
  return patches;
}
