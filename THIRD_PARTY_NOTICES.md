# Third-party components

n364-editor-librarian itself is under the PolyForm Noncommercial License 1.0.0 ([LICENSE](LICENSE), [NOTICE](NOTICE)). This repository does not contain the components below; `npm ci` installs them from the npm registry (versions in `package-lock.json`). An installer built with `npm run dist:*` does contain them, each under its own licence.

What ends up inside a built app:

| Component | Used for | Licence |
|---|---|---|
| [Electron](https://www.electronjs.org/) 45 | app shell; carries Chromium, Node.js and their libraries | MIT; Chromium and the bundled libraries under their own licences, listed in `LICENSES.chromium.html` inside every Electron build |
| [React](https://react.dev/) and react-dom 18, scheduler | interface (bundled into the renderer by Vite) | MIT |
| [@julusian/midi](https://github.com/julusian/node-midi) | MIDI input and output (a node wrapper for RtMidi; optional) | MIT |
| [RtMidi](https://www.music.mcgill.ca/~gary/rtmidi/) (inside @julusian/midi) | the native MIDI layer | MIT-style, see its licence file in the package |
| node-addon-api, pkg-prebuilds (@julusian/midi) | loading the native addon | MIT |

Build and test tools (Vite, Vitest, TypeScript, ESLint, Prettier, electron-vite, electron-builder and their dependencies) are not part of a built app. The licences of everything that is part of it were checked on 03.12.2026: MIT, ISC and Apache-2.0 only, no copyleft.

## Korg

Korg, N264, N364, X2, X3 and X5 are trademarks of Korg Inc.; this project is not affiliated with or endorsed by Korg. No Korg software, manuals or factory data are included in this repository. Two small blocks of default parameter values (`INIT_PROGRAM_B64`, `INIT_COMBI_B64` in `src/shared/korg/patchGen.ts`, 164 and 136 bytes) were read from an official factory file to make "New patch" match the synth's own initialise; they hold default values, not sound data.

## Protocol references

The SysEx protocol facts come from the Korg manuals, real dumps, the Korg X3 documentation, Peter Lazarus' `pcg.h` (freeware, no licence text) and the JSynthLib `KorgX3` driver (GPL). The parameter tables (offsets, ranges, effect layouts) were transcribed by hand from `pcg.h` and cross-checked against that driver; only protocol facts were taken, and no file of these projects is in this repository. Links are in [docs/research/materials_index_RU.md](docs/research/materials_index_RU.md) and [docs/SYSEX.md](docs/SYSEX.md).
