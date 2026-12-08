# Changelog

All notable changes are documented here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

Dates before December 2026 refer to private development; the public history starts in December 2026.

## [Unreleased]

### Changed

- Licence: PolyForm Noncommercial 1.0.0 (source-available) replaces the MIT licence of the early development copies (`LICENSE`, `NOTICE`, `THIRD_PARTY_NOTICES.md`). Nothing was released or tagged under MIT.
- README in English and Russian, rewritten against the code; `docs/STATUS.md` describes what works and what is verified.
- CI and release workflows install with `npm ci` (the lockfile is committed).
- Dependencies updated to clear the Dependabot alerts: Electron 31 to 45, electron-builder 24 to 26, electron-vite 2 to 3, Vite 5 to 6, Vitest 1 to 4. Node 22.12 or newer is required.
- `overrides` in `package.json` move `minimatch` to 11.0.8 or newer (under `app-builder-lib`, `@electron/universal` and `@typescript-eslint/typescript-estree`, with the old 3.x and 5.x copies kept for `@electron/asar`, `glob`, `dir-compare` and `filelist`) and `tar` (inside `app-builder-lib`) to 8.0.2 or newer; the lockfile is the same under npm 10 and npm 11, closing the `minimatch` and most `tar` advisories. `tar` under `node-gyp` stays on 7.x because node-gyp 12 and 13 call the tar 7 API. `esbuild` is now listed in devDependencies (the screenshot script imports it).

### Fixed

- Envelope cards: the title and each stage value are on their own lines.
- Toolbar wraps onto a second row at 1280 px; no horizontal scrollbar, no truncated labels.
- Inspector lists a received All-Data dump instead of "No SysEx data loaded".
- No Learn button on locked (`todo` or read-only) parameters.

### Removed

- `scripts/init-git.sh` and `scripts/init-git.ps1` (one-time scaffolding scripts).
- Links to unofficial copies of the Korg service manual from the research index.

## [0.1.0] - not released yet

The first version in this repository (3 December 2026), `version` in `package.json`; no tag and no installer yet. SysEx core (framing, Korg 7-bit packing, checksum, parsers, parameter map with confidence tags), librarian and editor UI, `.syx`, `.PCG`, `.EXL` and CSV import and export, All-Data send with ACK handling, live edit with MIDI-learn, SysEx monitor, 64 unit tests.
