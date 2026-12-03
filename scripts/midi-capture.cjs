#!/usr/bin/env node
/**
 * Headless MIDI capture / probe tool for confirming the N364 SysEx protocol on
 * real hardware. Uses @julusian/midi (the same backend the app uses).
 *
 * Usage:
 *   node scripts/midi-capture.cjs list
 *   node scripts/midi-capture.cjs probe   [--in <substr|index>] [--seconds 8]
 *   node scripts/midi-capture.cjs capture [--in <substr|index>] [--seconds 30] [--out dump.syx]
 *
 * `probe`   prints EVERY incoming MIDI message (incl. active-sensing) — use it to
 *           verify the N364 is connected & transmitting through the interface.
 * `capture` receives full SysEx dumps (F0..F7), reassembling fragments, prints a
 *           hex + decoded summary, and writes the raw bytes to a .syx file.
 *
 * The N364 is DIN-MIDI only; it appears through your interface port (e.g.
 * "USB MIDI Interface"), not as its own named port.
 */
'use strict';

const fs = require('node:fs');

let midi;
try {
  midi = require('@julusian/midi');
} catch (e) {
  console.error('FATAL: @julusian/midi not available:', e.message);
  process.exit(2);
}

function parseArgs(argv) {
  const args = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith('--')) args[a.slice(2)] = argv[++i];
    else args._.push(a);
  }
  return args;
}

function listPorts() {
  const input = new midi.Input();
  const output = new midi.Output();
  console.log('INPUT PORTS:');
  for (let i = 0; i < input.getPortCount(); i++) console.log(`  [${i}] ${input.getPortName(i)}`);
  console.log('OUTPUT PORTS:');
  for (let i = 0; i < output.getPortCount(); i++) console.log(`  [${i}] ${output.getPortName(i)}`);
  input.closePort();
  output.closePort();
}

function resolveInputIndex(input, sel) {
  const n = input.getPortCount();
  if (sel === undefined) {
    // default: first port whose name matches usb/din/midi/korg, else 0
    for (let i = 0; i < n; i++) if (/usb|din|midi out|n364|korg/i.test(input.getPortName(i))) return i;
    return n ? 0 : -1;
  }
  if (/^\d+$/.test(sel)) return Number(sel);
  for (let i = 0; i < n; i++) if (input.getPortName(i).toLowerCase().includes(sel.toLowerCase())) return i;
  return -1;
}

const hex = (bytes) => bytes.map((b) => b.toString(16).padStart(2, '0')).join(' ');

function decodeKorgFrame(bytes) {
  if (bytes.length < 5 || bytes[0] !== 0xf0) return null;
  if (bytes[1] !== 0x42) return { mfr: bytes[1], note: 'non-Korg manufacturer' };
  const ch = bytes[2] & 0x0f;
  const model = bytes[3];
  const func = bytes[4];
  const FUNC = {
    0x4c: 'PROGRAM_PARAM_DUMP', 0x4d: 'COMBI_PARAM_DUMP', 0x48: 'SEQUENCE_DATA_DUMP',
    0x50: 'ALL_DATA_DUMP', 0x51: 'GLOBAL_DATA_DUMP', 0x52: 'DRUM_DATA_DUMP',
    0x41: 'PARAM_CHANGE', 0x4e: 'MODE_CHANGE', 0x23: 'DATA_LOAD_COMPLETED', 0x24: 'DATA_LOAD_ERROR',
  };
  return { ch, model: '0x' + model.toString(16), func: '0x' + func.toString(16), funcName: FUNC[func] || 'UNKNOWN' };
}

function run() {
  const args = parseArgs(process.argv.slice(2));
  const cmd = args._[0] || 'list';
  if (cmd === 'list') return listPorts();

  const seconds = Number(args.seconds || (cmd === 'probe' ? 8 : 30));
  const input = new midi.Input();
  const idx = resolveInputIndex(input, args.in);
  if (idx < 0 || idx >= input.getPortCount()) {
    console.error(`No matching input port for "${args.in}". Available:`);
    for (let i = 0; i < input.getPortCount(); i++) console.error(`  [${i}] ${input.getPortName(i)}`);
    process.exit(1);
  }
  const portName = input.getPortName(idx);

  // ensure we actually receive SysEx; for probe also show timing/sensing
  if (cmd === 'probe') input.ignoreTypes(false, false, false);
  else input.ignoreTypes(false, true, true);

  const outFile = args.out || (cmd === 'capture' ? `n364-capture-${Date.now()}.syx` : null);
  const collected = []; // array of Uint8Array messages
  let pending = []; // reassembly buffer for split sysex
  let total = 0;
  let nonSysexSeen = 0;
  let lastMsgNs = 0n;
  const quietMs = Number(args.quiet || 3000); // finalize this long after the last byte once we have a dump

  input.on('message', (delta, message) => {
    total++;
    if (cmd === 'probe') {
      const tag = message[0] === 0xf0 ? 'SYSEX' : message[0] === 0xfe ? 'ACTIVE_SENSING' : 'MIDI';
      console.log(`[${tag}] len=${message.length} ${hex(message.slice(0, 24))}${message.length > 24 ? ' ...' : ''}`);
      return;
    }
    // capture mode: reassemble F0..F7 (only SysEx activity resets the quiet timer)
    if (message[0] === 0xf0) pending = message.slice();
    else if (pending.length) pending = pending.concat(message);
    else { nonSysexSeen++; return; }
    lastMsgNs = process.hrtime.bigint();
    if (pending[pending.length - 1] === 0xf7) {
      const msg = Uint8Array.from(pending);
      pending = [];
      collected.push(msg);
      const dec = decodeKorgFrame(Array.from(msg));
      console.log(`\n>>> SysEx received: ${msg.length} bytes`);
      console.log(`    head: ${hex(Array.from(msg.slice(0, 8)))}`);
      console.log(`    tail: ${hex(Array.from(msg.slice(-4)))}`);
      if (dec) console.log(`    decoded: ${JSON.stringify(dec)}`);
    }
  });

  input.openPort(idx);
  console.log(`Listening on [${idx}] "${portName}" for ${seconds}s (${cmd})...`);
  if (cmd === 'capture') console.log('Now trigger a MIDI data dump on the N364 (Global/Disk menu).');

  const started = process.hrtime.bigint();
  const timer = setInterval(() => {
    const nowNs = process.hrtime.bigint();
    const elapsedNs = Number(nowNs - started);
    // Only auto-stop once a REAL bulk dump (not a tiny control msg like a
    // mode-change) has been captured and the line has gone quiet.
    const haveDump = collected.some((m) => m.length > 1000);
    const quietReached =
      cmd === 'capture' && haveDump && lastMsgNs > 0n &&
      Number(nowNs - lastMsgNs) >= quietMs * 1e6;
    if (elapsedNs >= seconds * 1e9 || quietReached) {
      clearInterval(timer);
      if (quietReached) console.log(`\n(auto-stop: ${(quietMs / 1000)}s of silence after a dump)`);
      input.closePort();
      console.log(`\n--- done: ${total} messages, ${collected.length} complete SysEx, ${nonSysexSeen} stray non-sysex ---`);
      if (cmd === 'capture' && collected.length && outFile) {
        const totalLen = collected.reduce((n, m) => n + m.length, 0);
        const buf = Buffer.alloc(totalLen);
        let o = 0;
        for (const m of collected) { buf.set(m, o); o += m.length; }
        fs.writeFileSync(outFile, buf);
        console.log(`Wrote ${totalLen} bytes to ${outFile}`);
      } else if (cmd === 'capture') {
        console.log('No SysEx captured. Check: synth powered on, MIDI OUT->interface IN cabled, and the dump was actually triggered.');
      }
      process.exit(0);
    }
  }, 100);
}

run();
