/**
 * Patch generation helpers: create new/initialised patches and randomise an
 * existing one. The init templates are the real factory "InitProg00" /
 * "InitCombi0" blocks (164 / 136 bytes) extracted from the official INITIAL.PCG,
 * so a "New patch" matches what the synth's own initialise produces.
 *
 * Pure protocol core: no node/electron imports (uses the Web `atob` global,
 * available in both the renderer and Vitest's Node env).
 */
import type { Patch } from './model';
import {
  PROGRAM_PARAMS,
  COMBI_PARAMS,
  PROGRAM_SIZE,
  COMBI_SIZE,
  PROGRAM_NAME_LENGTH,
  COMBI_NAME_LENGTH,
  type ParamDef,
} from './paramMap';
import { writeParam } from './paramValue';
import { encodeName } from './text';

const INIT_PROGRAM_B64 =
  'SW5pdFByb2cwMAAAAAAAAAAAAAAAAAAAAAAAAAAAMgAAAAAAAAIAAAAAMgAAAAAAAABjPAAAAAAAAAAAAAAAAAAyPAAAAAAAYwBjAGMAAAAAAJkAAAAPAAAyAAAAAAAAAGM8AAAAAAAAAAAAAAAAADI8AAAAAABjAGMAYwAAAAAAmQAAAA8AAAAAAAAAZQEAAAAAAAAAAAAAAAAAAAAAAAAAAAA=';
const INIT_COMBI_B64 =
  'SW5pdENvbWJpMAQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAB/AAAPAH8AfwE/AAF/AAAPAH8AfwE/AQJ/AAAPAH8AfwE/AgN/AAAPAH8AfwE/AwR/AAAPAH8AfwE/BAV/AAAPAH8AfwE/BQZ/AAAPAH8AfwE/Bgd/AAAPAH8AfwE/Bw==';

function fromB64(s: string): Uint8Array {
  const bin = atob(s);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

/** A freshly initialised Program patch (factory init template, renamed). */
export function initProgram(name = 'New Prog', index = -1): Patch {
  const raw = fromB64(INIT_PROGRAM_B64).slice(0, PROGRAM_SIZE);
  raw.set(encodeName(name, PROGRAM_NAME_LENGTH), 0);
  return { kind: 'program', index, name, raw, originalRaw: raw.slice(), dirty: true };
}

/** A freshly initialised Combination patch. */
export function initCombi(name = 'New Combi', index = -1): Patch {
  const raw = fromB64(INIT_COMBI_B64).slice(0, COMBI_SIZE);
  raw.set(encodeName(name, COMBI_NAME_LENGTH), 0);
  return { kind: 'combination', index, name, raw, originalRaw: raw.slice(), dirty: true };
}

function randomValue(def: ParamDef, rng: () => number): number | boolean {
  if (def.type === 'bit') return rng() < 0.5;
  const min = def.min ?? 0;
  const max = def.type === 'enum' ? (def.options?.length ?? 1) - 1 : def.max ?? 99;
  return Math.round(min + rng() * Math.max(0, max - min));
}

/**
 * Randomise the editable numeric/enum/bit params of a patch (skips `todo`,
 * read-only, and name fields, and the effect-param unions). `rng` is injectable
 * for deterministic tests.
 */
export function randomizePatch(patch: Patch, rng: () => number = Math.random): Patch {
  const defs = patch.kind === 'combination' ? COMBI_PARAMS : PROGRAM_PARAMS;
  let raw: Uint8Array = patch.raw.slice();
  for (const def of defs) {
    if (def.type === 'name' || def.confidence === 'todo' || def.readOnly || def.size > 1) continue;
    raw = writeParam(raw, def, randomValue(def, rng));
  }
  return { ...patch, raw, dirty: true };
}
