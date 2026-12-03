# n364-editor-librarian

**English** · [Русский](README.ru.md)

[![License: PolyForm Noncommercial 1.0.0](https://img.shields.io/badge/license-PolyForm%20Noncommercial%201.0.0-orange)](LICENSE)
[![CI](https://github.com/therudywolf/n364-editor-librarian/actions/workflows/ci.yml/badge.svg)](https://github.com/therudywolf/n364-editor-librarian/actions/workflows/ci.yml)

Desktop MIDI editor and SysEx librarian for the Korg N264 and N364 workstations. Electron, React and a pure TypeScript SysEx core. It receives dumps from the synth over MIDI, edits programs and combinations, and keeps a patch library in files. Source-available under the PolyForm Noncommercial License: free for noncommercial use, not open source. Not affiliated with Korg.

## What it does

- **Librarian.** Receives Program (`0x4C`), Combination (`0x4D`) and All-Data (`0x50`) dumps and lists the 200 programs and 200 combinations by name, in banks A and B (A00–A99, B00–B99). Search, drag-and-drop reorder, rename, duplicate, delete, copy between banks, revert, undo and redo (Ctrl/Cmd+Z), a diff against the state that was loaded, New (an init patch) and Randomize.
- **Files.** Opens and saves `.syx`, KORG5 `.PCG` and `.EXL`, and exports the patch names as CSV for a DAW. After a library is saved as `.syx` or `.PCG`, the app parses the written bytes again and logs PASS or FAIL; an All-Data export logs a re-parse summary; `.EXL` and CSV files are not re-checked.
- **Editor.** Program tabs General, OSC, Pitch, Filter, Amp, LFO and Effects; combination tabs Timbres and Zones; a Global tab for the Global section of an All-Data dump. Enum lists (the 47 effect types among them), signed bipolar controls and draggable envelope graphs. Every parameter carries a confidence tag (`confirmed`, `x3-crossref`, `todo`); a `todo` parameter is locked instead of guessed.
- **Device.** Lists the MIDI ports and sends All-Data back to the synth, waits for the `0x23` ACK and reports a `0x24` NAK. Live edit sends Parameter Change (`0x41`) for the controls that have a realtime number; for the others, MIDI-learn binds the number from what the synth transmits when you turn the knob. A SysEx monitor shows the traffic.

How much of the protocol was checked on a real N364 is in [docs/SYSEX.md](docs/SYSEX.md), tag by tag. In short: framing, 7-bit packing, the name at offset 0, the 164-byte program and 136-byte combination blocks, the All-Data layout, signed values and a few parameters (octaves, OSC2 detune, VDF cutoff, VDA level, VDA EG attack time, the global master tune) are confirmed by the author on the synth. The rest of the parameter map comes from the Korg X3 documentation and Peter Lazarus' `pcg.h` and is tagged `x3-crossref`.

Saving a `.PCG` writes programs, combinations and their name directories; the Global and Drum sections are written as zeros. `patchPcgInPlace()` in `src/shared/library/pcgFile.ts` is meant to keep them byte-identical (it has no test yet), but the UI does not call it.

## What is not here

- **Korg data.** The factory preload, the manuals and the author's hardware captures are not redistributed; `test/fixtures/` is in `.gitignore`. `npm run fixtures:fetch` downloads Korg's public preload zip into `test/fixtures/public/`.
- **Test data.** The 62 tests need none of it. Only `scripts/smoke.cjs` (a hidden-window launch check of the built app, run with Electron) reads an All-Data dump of your own from `test/fixtures/hw/n364-alldata-dump.syx`.
- **Installers.** No release is published. `npm run dist:win` and `npm run dist:mac` build unsigned ones. Tried: a Windows `--dir` build. Not tried: the NSIS installer, macOS, Linux.

## Quick start

```bash
npm ci
npm run dev          # the app, with hot reload
```

Needs Node 22.12 or newer (Electron 45). The native MIDI addon `@julusian/midi` is an optional dependency: without it the app still opens and works as a file librarian.

```bash
npm run build        # compiles main, preload and renderer into out/
npm run dist:win     # installer into dist/ (unsigned)
npm run dist:mac     # dmg and zip into dist/ (unsigned)
```

## Repository layout

| Path | What |
| ---- | ---- |
| `src/shared/korg` | pure SysEx core: framing, packing, checksum, parsers, parameter map |
| `src/shared/library` | `.syx`, `.PCG` and `.EXL` files |
| `src/main` | Electron main: MIDI service, IPC, file dialogs |
| `src/preload` | allow-list `window.api` bridge |
| `src/renderer` | React UI: device bar, library, editor, monitor |
| `docs/` | [SYSEX](docs/SYSEX.md), [ARCHITECTURE](docs/ARCHITECTURE.md), [ROADMAP](docs/ROADMAP.md), [CONTRIBUTING](docs/CONTRIBUTING.md), [ADR](docs/adr), research notes in Russian ([docs/research](docs/research)) |
| `test/` | Vitest specs |

The protocol in one line: `F0 42 3n 35 <func> … F7`, Korg `0x42`, model `0x35` (shared with the X2, X3 and X5), bulk payloads packed in Korg's 7-bit scheme.

## Checks

```bash
npm run typecheck
npm test             # 62 tests in 13 files, about a second
npm run lint
```

[CI](.github/workflows/ci.yml) runs typecheck and tests on Linux and compiles on macOS and Windows. Changes: [CHANGELOG.md](CHANGELOG.md). State of the project: [docs/STATUS.md](docs/STATUS.md).

## Licence

[PolyForm Noncommercial License 1.0.0](LICENSE). The source is available, but this is not an open-source licence.

In plain words:

- You may run, read, change, fork and share it for any noncommercial purpose: personal use, study, hobby projects, research, and use by charities, schools, public research bodies and government institutions.
- Keep the licence text and the notice from [NOTICE](NOTICE) with every copy and with the changes you share: `Required Notice: Copyright (c) 2026 Rudy Wolf (https://github.com/therudywolf)`.
- Commercial use needs the author's written permission: selling it, putting it into a paid product or service, using it for a company's business.

[LICENSE](LICENSE) is the text that counts; this summary is not legal advice. Third-party components keep their own licences: [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md). Contributions: [docs/CONTRIBUTING.md](docs/CONTRIBUTING.md).

## Sources

Built from public documentation and the author's own SysEx captures; the list is in [docs/research/materials_index_RU.md](docs/research/materials_index_RU.md) and at the end of [docs/SYSEX.md](docs/SYSEX.md). The parameter tables (offsets, ranges, effect layouts) were transcribed by hand from `pcg.h` (Peter Lazarus, via Pitstop) and cross-checked against the Korg X3 documentation and the JSynthLib X3 driver (GPL): only protocol facts were taken, and no file of these projects is in this repository. Korg, N264 and N364 are trademarks of Korg Inc.

## Security

See [SECURITY.md](SECURITY.md).
