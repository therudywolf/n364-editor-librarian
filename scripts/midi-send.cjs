#!/usr/bin/env node
/**
 * Send a .syx file (one or more F0..F7 messages) to the N364 and listen for an
 * ACK (0x23 DATA_LOAD_COMPLETED) or NAK (0x24 DATA_LOAD_ERROR). Used to verify
 * the host->synth LOAD path and to restore captured data.
 *
 * Usage: node scripts/midi-send.cjs <file.syx> [--out <substr|index>] [--in <substr>] [--delay 250]
 */
'use strict';
const fs = require('node:fs');
let midi;
try { midi = require('@julusian/midi'); } catch (e) { console.error('no @julusian/midi:', e.message); process.exit(2); }

function args(a) { const o = { _: [] }; for (let i = 0; i < a.length; i++) { if (a[i].startsWith('--')) o[a[i].slice(2)] = a[++i]; else o._.push(a[i]); } return o; }
const A = args(process.argv.slice(2));
const file = A._[0];
if (!file) { console.error('usage: midi-send.cjs <file.syx> [--out usb] [--delay 250]'); process.exit(1); }

function resolve(port, sel, dflt) { const n = port.getPortCount(); if (sel === undefined) { for (let i = 0; i < n; i++) if (dflt.test(port.getPortName(i))) return i; return n ? 0 : -1; } if (/^\d+$/.test(sel)) return +sel; for (let i = 0; i < n; i++) if (port.getPortName(i).toLowerCase().includes(sel.toLowerCase())) return i; return -1; }
function split(buf) { const out = []; let s = -1; for (let i = 0; i < buf.length; i++) { if (buf[i] === 0xf0) s = i; else if (buf[i] === 0xf7 && s >= 0) { out.push(Array.from(buf.subarray(s, i + 1))); s = -1; } } return out; }
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  const out = new midi.Output();
  const inp = new midi.Input();
  const oi = resolve(out, A.out, /usb|midi/i);
  const ii = resolve(inp, A.in, /usb|midi/i);
  if (oi < 0) { console.error('no output port'); process.exit(1); }
  console.log(`OUT [${oi}] ${out.getPortName(oi)}`);
  if (ii >= 0) { inp.ignoreTypes(false, true, true); inp.on('message', (_d, m) => { const f = m[0] === 0xf0 ? m[4] : null; const tag = f === 0x23 ? 'ACK (DATA_LOAD_COMPLETED)' : f === 0x24 ? 'NAK (DATA_LOAD_ERROR)' : f === 0x21 ? 'WRITE_COMPLETED' : f === 0x22 ? 'WRITE_ERROR' : f === 0x26 ? 'FORMAT_ERROR' : `func 0x${(f ?? -1).toString(16)}`; console.log(`<< IN ${m.length}B: ${tag}`); }); inp.openPort(ii); console.log(`IN  [${ii}] ${inp.getPortName(ii)} (listening for ACK/NAK)`); }
  out.openPort(oi);

  const msgs = split(fs.readFileSync(file));
  const delay = Number(A.delay || 250);
  const totalBytes = msgs.reduce((n, m) => n + m.length, 0);
  // DIN-MIDI is 31250 baud, ~10 bits/byte. CoreMIDI sends async, so the port
  // must stay open until the bytes have actually clocked out, or the transfer is
  // cut off. Drain = transmission time + a margin for synth load + ACK.
  const drainMs = Number(A.wait) * 1000 || Math.ceil((totalBytes * 10) / 31250 * 1000) + 6000;
  console.log(`Sending ${msgs.length} msg(s), ${totalBytes}B (~${(totalBytes * 10 / 31250).toFixed(1)}s on the wire) from ${file}...`);
  for (let i = 0; i < msgs.length; i++) {
    out.sendMessage(msgs[i]);
    console.log(`>> queued #${i + 1}/${msgs.length}: ${msgs[i].length}B func 0x${msgs[i][4].toString(16)}`);
    await sleep(delay);
  }
  console.log(`All queued; holding port open ${(drainMs / 1000).toFixed(0)}s for transmission + ACK/NAK...`);
  await sleep(drainMs);
  try { out.closePort(); } catch (e) {}
  try { inp.closePort(); } catch (e) {}
  console.log('DONE');
  process.exit(0);
})();
