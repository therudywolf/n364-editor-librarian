#!/usr/bin/env node
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const fixturesDir = join(process.cwd(), 'test', 'fixtures', 'public');

const sources = [
  {
    name: 'N264_N364_Preload.zip',
    url: 'https://cdn.korg.com/us/support/download/files/0356740c40f4c00d7d38cf1f1a08f4f0.zip?response-content-disposition=attachment%3Bfilename%2A%3DUTF-8%27%27N264_N364_Preload.zip&response-content-type=application%2Foctet-stream%3B',
    source: 'KORG USA N264/Factory Preload Data',
  },
];

await mkdir(fixturesDir, { recursive: true });

for (const source of sources) {
  const res = await fetch(source.url);
  if (!res.ok) throw new Error(`Failed to fetch ${source.source}: ${res.status} ${res.statusText}`);
  const bytes = new Uint8Array(await res.arrayBuffer());
  const out = join(fixturesDir, source.name);
  await writeFile(out, bytes);
  console.log(`wrote ${out} (${bytes.length} bytes)`);
}
