#!/usr/bin/env node
/**
 * Send a realtime PARAM_CHANGE (0x41) sweep to the N364, to test live-edit and to
 * identify which control a given parameter number drives (watch/listen on the synth).
 *
 * Usage: node scripts/midi-param.cjs --param 25 [--out usb] [--vals 0,25,50,75,99,40] [--delay 700] [--ch 0]
 * Frame: F0 42 3n 35 41 pLSB pMSB vLSB vMSB F7  (14-bit LE param/value).
 */
'use strict';
let midi;
try { midi = require('@julusian/midi'); } catch (e) { console.error('no @julusian/midi:', e.message); process.exit(2); }
function args(a) { const o = { _: [] }; for (let i = 0; i < a.length; i++) { if (a[i].startsWith('--')) o[a[i].slice(2)] = a[++i]; else o._.push(a[i]); } return o; }
const A = args(process.argv.slice(2));
const param = Number(A.param);
if (!Number.isFinite(param)) { console.error('need --param N'); process.exit(1); }
const ch = Number(A.ch || 0);
const vals = (A.vals || '0,25,50,75,99,40').split(',').map(Number);
const delay = Number(A.delay || 700);

const out = new midi.Output();
function resolve(sel) { const n = out.getPortCount(); if (sel === undefined) { for (let i = 0; i < n; i++) if (/usb|midi/i.test(out.getPortName(i))) return i; return n ? 0 : -1; } if (/^\d+$/.test(sel)) return +sel; for (let i = 0; i < n; i++) if (out.getPortName(i).toLowerCase().includes(sel.toLowerCase())) return i; return -1; }
const oi = resolve(A.out);
if (oi < 0) { console.error('no output'); process.exit(1); }
out.openPort(oi);
console.log(`OUT [${oi}] ${out.getPortName(oi)} — sweeping PARAM_CHANGE param ${param} (0x${param.toString(16)}) through ${vals.join(',')}`);

function frame(p, v) {
  return [0xf0, 0x42, 0x30 | (ch & 0x0f), 0x35, 0x41, p & 0x7f, (p >> 7) & 0x7f, v & 0x7f, (v >> 7) & 0x7f, 0xf7];
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  for (const v of vals) {
    out.sendMessage(frame(param, v));
    console.log(`>> param ${param} = ${v}`);
    await sleep(delay);
  }
  out.closePort();
  console.log('DONE');
})();
