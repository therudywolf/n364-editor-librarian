/** Export the library's patch names as CSV (handy for DAW track/patch lists). */
import type { Patch } from '../korg/model';

function row(kind: string, index: number, name: string): string {
  const bank = index < 100 ? 'A' : 'B';
  const slot = String(index % 100).padStart(2, '0');
  const safe = `"${name.replace(/"/g, '""')}"`;
  return `${kind},${bank}${slot},${index},${safe}`;
}

export function exportNameList(programs: Patch[], combinations: Patch[]): string {
  const lines = ['type,location,index,name'];
  programs.forEach((p, i) => lines.push(row('program', i, p.name)));
  combinations.forEach((p, i) => lines.push(row('combination', i, p.name)));
  return lines.join('\n') + '\n';
}
