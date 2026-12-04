# Changelog

All notable changes are documented here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

## [Unreleased]

### Changed

- Licence: PolyForm Noncommercial 1.0.0 instead of MIT (`LICENSE`, `NOTICE`, `THIRD_PARTY_NOTICES.md`). The repository was private until now and was never published under MIT.
- README in English and Russian, rewritten against the code; `docs/STATUS.md` holds the publication checklist.
- CI and release workflows install with `npm ci` (the lockfile is committed).
- Dependencies updated to close 137 Dependabot alerts: Electron 31 to 45, electron-builder 24 to 26, electron-vite 2 to 3, Vite 5 to 6, Vitest 1 to 4. Node 22.12 or newer is required.

### Fixed

- Envelope cards: the title and each stage value are on their own lines.
- Toolbar wraps onto a second row at 1280 px; no horizontal scrollbar, no truncated labels.
- Inspector lists a received All-Data dump instead of "No SysEx data loaded".
- No Learn button on locked (`todo` or read-only) parameters.

### Removed

- `scripts/init-git.sh` and `scripts/init-git.ps1` (one-time scaffolding scripts).
- Links to unofficial copies of the Korg service manual from the research index.

## [0.1.0] - not released yet

The first version in the repository (14 June 2026), `version` in `package.json`; no tag and no installer yet. SysEx core (framing, Korg 7-bit packing, checksum, parsers, parameter map with confidence tags), librarian and editor UI, `.syx`, `.PCG`, `.EXL` and CSV import and export, All-Data send with ACK handling, live edit with MIDI-learn, SysEx monitor, 62 unit tests.
