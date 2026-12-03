# Roadmap — full implementation

Path from today's **working, hardware-verified librarian + editor** to a finished,
MidiQuest/SoundTower-class product for the Korg N264/N364.

**Status:** ✅ done · 🔄 partial · ⬜ todo
**Blocker (what unblocks the item):** 🟢 pure code · 🔵 needs `pcg.h` text · 🟠 needs
the synth (hardware capture / a short user action) · ⚙️ release tooling

> The single highest-leverage unblock is **fetching `pcg.h`** (links in
> `docs/research/N364_param_offsets.md`; read it locally, do not commit it). That
> alone unblocks the effect-param unions, Global, and Drum structs (🔵 items)
> without any hardware.

---

## ✅ Phase 0 — Foundation (done)

- Pure SysEx core (framing, Korg bit-bucket packing, checksum, name decode),
  Electron app (sandboxed renderer, IPC allow-list), 3-process build, CI, tests.

## 🔄 Phase 1 — Protocol confirmation (mostly done)

- [x] 🟠 Program/combi strides **164 / 136**, name@0 — confirmed (factory PCG + live dump).
- [x] 🟠 **ALL-DATA (0x50)** wire format decoded (3-byte header + one packed stream;
      global/drum · 200 combis · 200 programs · trailing).
- [x] 🟠 **Value encoding** = signed two's-complement (negatives 0xFF/0xFE).
- [x] 🟠 **Host → synth load** verified byte-perfect; **0x23 ACK** and **0x4E
      mode-change** confirmed.
- [ ] 🟠 `0x4C` / `0x4D` **single-bank** dump header (1 vs 3 bytes) + checksum —
      capture a Program-only and Combi-only dump and diff.
- [ ] 🟠 `0x51` Global / `0x52` Drum **dump** formats — capture each from the synth.
- [ ] 🟠 **Host-initiated dump request** bytes — experiment (send candidates, listen)
      or document that dumps stay synth-initiated.
- [ ] 🔵 Identify the **`0x56`** companion message (looks RPPR/pattern; body begins "RPP").
- **Acceptance:** every dump type round-trips (parse → rebuild → re-send → ACK →
  byte-identical re-dump); checksum policy documented per dump type.

## 🔄 Phase 2 — Program editor (complete the sound engine)

- [x] 🟢 Full param map from `pcg.h`/JSynthLib, validated against 200 factory programs
      (range check); confidence gating; interactive pitch/filter/amp EG graphs.
- [x] 🟠 Hardware-confirmed: cutoff @50/97, octaves @14/17, detune @19, VDA-EG attack @71.
- [x] 🔵 **Effect-parameter unions** — done: all 47 types transcribed from `pcg.h`
      into `src/shared/korg/effects.ts`; the Effects tab now renders type-specific
      controls per slot (reverb/delay/chorus/distortion/EQ/rotary…). Byte
      signedness/ranges still x3-crossref (confirm on hardware later).
- [ ] 🟠 **Promote more offsets to `confirmed`** via one-knob captures (filter EG,
      LFO/MG, OSC level/pan, pitch EG, effect type/balance). Batch a few per session.
- [ ] 🔵/🟠 **Multisound name list** (≈430 names) → real OSC1/OSC2 multisound dropdown.
- [x] 🟠 **Realtime `PARAM_CHANGE` (0x41) CONFIRMED both ways** — synth transmits +
      accepts; **VDF Cutoff = param 25** mapped; live-edit wired (debounced). In-app
      **MIDI-learn** lets the user bind any other control's number (no code needed).
- **Acceptance:** every Filter/Amp/LFO/Pitch/Effects control edits the correct byte
  (validated against hardware), the Effects tab shows type-specific parameters, and
  live edit moves the intended knob on the synth.

## 🔄 Phase 3 — Combination editor

- [x] 🟢 8 timbres (program #, level, transpose, detune, pan, send, key/vel zones).
- [ ] 🔵/🟠 **Timbre Control-Filter** + **Channel/Mode** bit decode (per-message MIDI
      filter bits; channel + OFF/INT/EXT/BOTH mode) — split into real toggles/enums.
- [x] 🟢 Timbre **Program → program-name dropdown** (resolves against the loaded bank).
- [ ] 🟢 Combi effect-routing UI + per-timbre mute/solo/audition.
- **Acceptance:** a combination round-trips with all 8 timbres editable and
  hardware-verified on a couple of fields.

## ⬜ Phase 4 — Global & Drum-Kit editors

- [ ] 🔵/🟠 **Global editor**: master tune, key transpose, velocity & AT curves,
      global MIDI channel, local on/off, SysEx/MIDI filters, scale type/key — from
      the `pcg.h` GLOBAL struct (offsets within the 0x50 global section [0..1708)),
      confirmed by one-knob captures.
- [ ] 🔵/🟠 **Drum-Kit editor**: per-key sample index, level, tune, pan, effect send,
      group/exclusive — from the `pcg.h` DRUM struct (author-unverified → confirm on hw).
- **Acceptance:** Global and at least one Drum Kit edit + write back + re-dump match.

## 🔄 Phase 5 — Librarian completeness

- [x] 🟠 Receive/send (both verified), Banks A/B, reorder (drag-drop), rename, copy
      A↔B, revert, duplicate, delete, **New** (init), **Randomize**, import, export
      `.syx`/`.PCG`/`.EXL`/CSV with export self-verify.
- [ ] 🟢 **Full `.PCG` round-trip preserving Global/Drum** — `patchPcgInPlace()`
      (core, done) edits the program/combi sections + name dirs in-place, leaving
      everything else byte-identical; the UI export still uses `buildPcg`, which
      writes Global/Drum as zeros. Wire it in.
- [x] 🟢 **Bank diff** view — `diffBanks` vs the loaded baseline; changed/renamed
      rows marked, summary in the inspector.
- [x] 🟢 **Undo/redo** — bounded history of all edits/librarian ops, Ctrl/Cmd+Z.
- [ ] 🟢 **Single-patch / single-bank** send & load (not only All-Data) once 0x4C/0x4D
      headers are confirmed (Phase 1).
- [ ] 🟢 Multi-file library, drag patches between open files, patch search across files.
- [ ] 🟢 Patch compare/audition, favourites/categories/tags.
- **Acceptance:** load a `.PCG`, edit a program, save, reload — global/drum intact,
  edited program changed; diff view shows exactly what changed.

## 🔄 Phase 6 — Realtime / device UX

- [x] 🟢 **Bulk-send flow control + drain** — the app's send now keeps the output
      open for the wire-drain time (computed from byte count), resolves early on
      `0x23` ACK, reports `0x24` NAK, and emits progress. (Retry-on-NAK still ⬜.)
- [x] 🟠 Live-edit for `0x41` params (debounced) + in-app MIDI-learn to bind numbers.
- [ ] 🟢 Device auto-detect, clear connection/error states, MIDI thru/monitor.
- **Acceptance:** sending a full library shows progress, waits for ACKs, never
  truncates, and reports failures clearly.

## ⬜ Phase 7 — Polish & UX

- [ ] 🟢 Keyboard navigation/shortcuts, accessibility, resizable/persistent layout.
- [ ] 🟢 Value displays matching the synth's exact units/labels; reference name lists
      (multisounds, effects, drum samples, categories).
- [ ] 🟢 Onboarding, tooltips, "why is this locked" affordances, themes.

## ⬜ Phase 8 — Release engineering ⚙️

- [ ] App icons (have a base set) finalised; macOS **signed + notarized `.dmg`**,
      Windows **signed NSIS `.exe`**.
- [ ] Auto-update channel; CI release pipeline; semver + changelog.
- [ ] User manual / docs site; in-app help.

## ⬜ Phase 9 — Stretch / optional

- [ ] Sequencer/Song (`0x48`) backup & restore (and a minimal viewer).
- [ ] Optional Web MIDI backend toggle (browser build).
- [ ] Patch morphing / generative tools; library sync.
- [ ] Sibling models (X2/X3/X5/N264) via the shared `0x35` format.

---

## Dependency map (what to do, in order)

1. **🔵 Fetch `pcg.h`** → unblocks Phase 2 effects, Phase 4 Global+Drum,
   Phase 3 timbre bits. *Needs neither the synth nor a user.*
2. **🟠 Hardware capture sessions** (short, batched): one-knob diffs to promote
   offsets (Phase 2/3/4) and confirm `0x41` realtime numbers (Phase 2/6); capture
   `0x4C`/`0x4D`/`0x51`/`0x52` dumps (Phase 1) to verify single-bank/global/drum I/O.
3. **🟢 Pure-code** features (Phase 5/6/7) — can proceed any time, in parallel.
4. **⚙️ Release** (Phase 8) — last, once the above stabilise.

## Definition of done (product)

Every visible control edits the correct, hardware-verified byte (or is honestly
locked); all dump types receive/send/round-trip with ACK flow control; `.PCG`/`.EXL`/
`.syx`/CSV import-export round-trip losslessly; Program/Combi/Global/Drum all
editable; signed installers for macOS + Windows; no parameter is presented as
working that isn't.

## Non-goals (for now)

- VST/AU plugin builds (would imply a JUCE rewrite — see ADR-0001).
- Full sequencer/song *editing* (backup/restore only).
