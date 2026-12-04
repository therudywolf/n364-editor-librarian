#!/usr/bin/env node
/**
 * Regenerates docs/img/*.png from the real app: builds it, makes a demo
 * All-Data dump from the app's own init templates (tools/demo-dump.ts), then
 * drives the built renderer in Electron and captures the window.
 *
 *   npm run screenshots
 */
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { build } from 'esbuild';
import electron from 'electron';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const shots = join(root, 'docs', 'img');
const tmp = mkdtempSync(join(tmpdir(), 'n364-shots-'));

try {
  const buildRun = spawnSync('npm run build', { cwd: root, stdio: 'inherit', shell: true });
  if (buildRun.status !== 0) throw new Error('npm run build failed');

  const bundle = join(tmp, 'demo-dump.mjs');
  await build({
    entryPoints: [join(root, 'tools', 'demo-dump.ts')],
    bundle: true,
    format: 'esm',
    platform: 'node',
    outfile: bundle,
    logLevel: 'error',
  });
  const { buildDemoDump } = await import(pathToFileURL(bundle).href);
  const dumpFile = join(tmp, 'dump.json');
  writeFileSync(dumpFile, JSON.stringify(buildDemoDump()));

  mkdirSync(shots, { recursive: true });
  const run = spawnSync(electron, [join(root, 'tools', 'capture-main.cjs')], {
    cwd: root,
    stdio: 'inherit',
    env: { ...process.env, DEMO_DUMP: dumpFile, SHOTS_DIR: shots },
  });
  if (run.status !== 0) throw new Error('Electron capture failed');
} finally {
  rmSync(tmp, { recursive: true, force: true });
}
