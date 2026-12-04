/**
 * Demo data for the README screenshots: one All-Data (0x50) dump with 200
 * invented programs and 200 invented combinations, built with the app's own
 * init templates and writer. Nothing here comes from a synthesizer or from
 * Korg data. Bundled by tools/make-screenshots.mjs (esbuild), not part of the app.
 */
import { buildAllData, GLOBAL_SECTION_SIZE } from '../src/shared/korg/allData';
import { initCombi, initProgram, randomizePatch } from '../src/shared/korg/patchGen';
import { PROGRAM_PARAMS } from '../src/shared/korg/paramMap';
import { writeParam } from '../src/shared/korg/paramValue';
import type { Patch } from '../src/shared/korg/model';

/** Small seeded generator (mulberry32) so the pictures are reproducible. */
function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const FIRST = [
  'Glass', 'Warm', 'Dusk', 'Iron', 'Pale', 'Neon', 'Soft', 'Slow', 'Deep', 'Salt',
  'Moss', 'Wolf', 'Frost', 'Amber', 'Cold', 'Hush', 'Dust', 'Rust', 'Ember', 'Wide',
];
const SECOND = ['Pad', 'Keys', 'Bass', 'Lead', 'Bell', 'Horn', 'Wash', 'Arp', 'Pipe', 'Tine'];
const COMBI_FIRST = ['Dusk', 'Moss', 'Salt', 'Iron', 'Neon', 'Pale', 'Wolf', 'Cold', 'Rust', 'Deep'];
const COMBI_SECOND = ['Duo', 'Live', 'Mix', 'Rig', 'Stack', 'Split', 'Trio', 'Layer'];

const byId = new Map(PROGRAM_PARAMS.map((d) => [d.id, d]));

function setNum(patch: Patch, id: string, value: number): Patch {
  const def = byId.get(id);
  if (!def) throw new Error(`unknown parameter ${id}`);
  return { ...patch, raw: writeParam(patch.raw, def, value) };
}

/** Plausible envelopes and levels instead of pure noise, so the graphs read well. */
function shape(patch: Patch, rng: () => number): Patch {
  let p = patch;
  const pick = (lo: number, hi: number): number => Math.round(lo + rng() * (hi - lo));
  for (const n of [1, 2]) {
    p = setNum(p, `osc${n}_vda_level`, n === 1 ? pick(80, 99) : pick(40, 80));
    p = setNum(p, `osc${n}_vda_eg_attack_time`, pick(0, 40));
    p = setNum(p, `osc${n}_vda_eg_attack_level`, 99);
    p = setNum(p, `osc${n}_vda_eg_decay_time`, pick(20, 70));
    p = setNum(p, `osc${n}_vda_eg_break_point`, pick(60, 90));
    p = setNum(p, `osc${n}_vda_eg_slope_time`, pick(20, 60));
    p = setNum(p, `osc${n}_vda_eg_sustain_level`, pick(50, 85));
    p = setNum(p, `osc${n}_vda_eg_release_time`, pick(15, 60));
    p = setNum(p, `osc${n}_vdf_cutoff`, pick(35, 90));
    p = setNum(p, `osc${n}_vdf_eg_attack_time`, pick(0, 45));
    p = setNum(p, `osc${n}_vdf_eg_attack_level`, pick(40, 95));
    p = setNum(p, `osc${n}_vdf_eg_decay_time`, pick(20, 70));
    p = setNum(p, `osc${n}_vdf_eg_break_point`, pick(20, 60));
    p = setNum(p, `osc${n}_vdf_eg_slope_time`, pick(20, 60));
    p = setNum(p, `osc${n}_vdf_eg_sustain_level`, pick(20, 70));
    p = setNum(p, `osc${n}_vdf_eg_release_time`, pick(15, 60));
  }
  return p;
}

export function buildDemoDump(): number[] {
  const rng = seeded(364);
  const programs: Patch[] = [];
  const combinations: Patch[] = [];
  for (let i = 0; i < 200; i++) {
    const name = `${FIRST[(i * 7) % 20]} ${SECOND[(i * 3 + Math.floor(i / 20)) % 10]}`.slice(0, 10);
    const p = shape(randomizePatch(initProgram(name, i), rng), rng);
    programs.push({ ...p, index: i, dirty: false, originalRaw: p.raw.slice() });
    const cname = `${COMBI_FIRST[(i * 3) % 10]} ${COMBI_SECOND[(i + Math.floor(i / 10)) % 8]}`.slice(0, 10);
    const c = initCombi(cname, i);
    combinations.push({ ...c, dirty: false });
  }
  const frame = buildAllData({
    globalRaw: new Uint8Array(GLOBAL_SECTION_SIZE),
    combinations,
    programs,
    trailingRaw: new Uint8Array(0),
  });
  return Array.from(frame);
}
