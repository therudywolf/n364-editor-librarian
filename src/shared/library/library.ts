import type { Patch, SysExDump } from '../korg/model';
import { COMBI_PARAMS, PROGRAM_PARAMS } from '../korg/paramMap';
import { bankKindForPatchKind, clonePatch, type BankKind } from '../korg/patchBank';
import { writeParam } from '../korg/paramValue';

export interface BankDiff {
  added: number[];
  removed: number[];
  changed: number[];
  renamed: number[];
}

function nameDef(kind: BankKind) {
  return (kind === 'programs' ? PROGRAM_PARAMS : COMBI_PARAMS).find((def) => def.id === 'name');
}

/**
 * Add `incoming` dumps to `prev`, replacing an earlier dump with the same
 * source and function code. Returns a new array; `prev` is not changed.
 */
export function upsertDumps(prev: SysExDump[], incoming: SysExDump[]): SysExDump[] {
  const next = prev.slice();
  for (const dump of incoming) {
    const key = `${dump.source ?? 'device'}:${dump.func}`;
    const idx = next.findIndex((d) => `${d.source ?? 'device'}:${d.func}` === key);
    if (idx >= 0) next[idx] = dump;
    else next.push(dump);
  }
  return next;
}

export function markSource(patches: Patch[], source: string): Patch[] {
  return patches.map((patch) => ({ ...patch, source, originalRaw: patch.originalRaw ?? patch.raw.slice() }));
}

export function renamePatch(patch: Patch, name: string): Patch {
  const kind = bankKindForPatchKind(patch.kind);
  const def = kind ? nameDef(kind) : undefined;
  const raw = def ? writeParam(patch.raw, def, name) : patch.raw.slice();
  return { ...patch, name, raw, dirty: true };
}

export function updatePatchRaw(patch: Patch, raw: Uint8Array, name = patch.name): Patch {
  return { ...patch, raw, name, dirty: true };
}

export function duplicatePatch(patches: Patch[], index: number): Patch[] {
  const source = patches[index];
  if (!source) return patches;
  const copy = clonePatch({ ...source, name: `${source.name || 'Patch'} Copy`, dirty: true }, index + 1);
  return reindex([...patches.slice(0, index + 1), copy, ...patches.slice(index + 1)]);
}

export function removePatch(patches: Patch[], index: number): Patch[] {
  return reindex(patches.filter((_, i) => i !== index));
}

export function movePatch(patches: Patch[], from: number, to: number): Patch[] {
  if (from === to || from < 0 || to < 0 || from >= patches.length || to >= patches.length) return patches;
  const next = patches.slice();
  const [patch] = next.splice(from, 1);
  next.splice(to, 0, patch);
  return reindex(next.map((p) => ({ ...p, dirty: true })));
}

export function diffBanks(before: Patch[], after: Patch[]): BankDiff {
  const added: number[] = [];
  const removed: number[] = [];
  const changed: number[] = [];
  const renamed: number[] = [];
  const max = Math.max(before.length, after.length);
  for (let i = 0; i < max; i++) {
    const a = before[i];
    const b = after[i];
    if (!a && b) added.push(i);
    else if (a && !b) removed.push(i);
    else if (a && b) {
      if (a.name !== b.name) renamed.push(i);
      if (!sameBytes(a.raw, b.raw)) changed.push(i);
    }
  }
  return { added, removed, changed, renamed };
}

function reindex(patches: Patch[]): Patch[] {
  return patches.map((patch, index) => ({ ...patch, index }));
}

function sameBytes(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}
