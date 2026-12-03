#!/usr/bin/env node
/**
 * MIDI-learn: listen for the realtime PARAM_CHANGE (0x41) messages the N364
 * transmits while you edit, and report which parameter NUMBER each wiggled
 * control uses. Wiggle ONE control up/down, pause ~2s, wiggle the next, etc.
 * Each "burst" of 0x41s with the same param number = one control.
 *
 * Usage: node scripts/midi-learn.cjs [--in usb] [--seconds 90]
 * Format: F0 42 3n 35 41 pLSB pMSB vLSB vMSB F7  (param/value = 14-bit LE).
 */
'use strict';
let midi;
try { midi = require('@julusian/midi'); } catch (e) { console.error('no @julusian/midi:', e.message); process.exit(2); }
function args(a) { const o = { _: [] }; for (let i = 0; i < a.length; i++) { if (a[i].startsWith('--')) o[a[i].slice(2)] = a[++i]; else o._.push(a[i]); } return o; }
const A = args(process.argv.slice(2));
const seconds = Number(A.seconds || 90);

const inp = new midi.Input();
function resolve(sel) { const n = inp.getPortCount(); if (sel === undefined) { for (let i = 0; i < n; i++) if (/usb|midi/i.test(inp.getPortName(i))) return i; return n ? 0 : -1; } if (/^\d+$/.test(sel)) return +sel; for (let i = 0; i < n; i++) if (inp.getPortName(i).toLowerCase().includes(sel.toLowerCase())) return i; return -1; }
const idx = resolve(A.in);
if (idx < 0) { console.error('no input port'); process.exit(1); }
inp.ignoreTypes(false, true, true);

const events = []; // {ms, param, value}
const start = process.hrtime.bigint();
const nowMs = () => Number(process.hrtime.bigint() - start) / 1e6;

inp.on('message', (_d, m) => {
  if (m[0] !== 0xf0 || m[4] !== 0x41) return;
  const param = (m[5] | (m[6] << 7));
  const value = (m[7] | (m[8] << 7));
  events.push({ ms: nowMs(), param, value });
  process.stdout.write(`0x41 param=${param} (0x${param.toString(16)}) value=${value}\n`);
});
inp.openPort(idx);
console.log(`Listening on [${idx}] "${inp.getPortName(idx)}" for ${seconds}s.`);
console.log('Wiggle ONE control up/down, pause ~2s, then the next. Tell me the order.');

setTimeout(() => {
  inp.closePort();
  // Aggregate per param across the WHOLE run: a wiggled control shows many
  // DISTINCT values; navigation/cursor-landing shows 1-2. Ignore the continuous
  // data-slider (param 1, which sweeps the full 0..16383). Report real controls.
  const byParam = new Map();
  for (const e of events) {
    const s = byParam.get(e.param) ?? { vals: new Set(), min: 1e9, max: -1e9, n: 0 };
    s.vals.add(e.value); s.min = Math.min(s.min, e.value); s.max = Math.max(s.max, e.value); s.n++;
    byParam.set(e.param, s);
  }
  const real = [...byParam.entries()]
    .filter(([p, s]) => p !== 1 && s.vals.size >= 4 && s.max <= 200) // exclude the 0..16383 slider
    .sort((a, c) => c[1].vals.size - a[1].vals.size);
  console.log(`\n==== ${events.length} events. WIGGLED CONTROLS (>=4 distinct values, not the data slider): ====`);
  for (const [p, s] of real) {
    console.log(`  param ${p} (0x${p.toString(16).padStart(2, '0')})  range ${s.min}..${s.max}  distinct=${s.vals.size}  hits=${s.n}`);
  }
  console.log(`(param 1 = the synth's continuous VALUE slider, ignored. Use the inc/dec or dial per control for cleanest results.)`);
  process.exit(0);
}, seconds * 1000);
