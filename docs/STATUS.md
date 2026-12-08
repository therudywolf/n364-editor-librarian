# Status

Stage: **alpha**, version `0.1.0` (`package.json`). There is no release, tag or installer yet; the app runs from source (Node 22.12 or newer, Electron 45). Licence: PolyForm Noncommercial 1.0.0 (source-available, not open source). Not affiliated with Korg.

## What works

- Librarian for the 200 programs and 200 combinations of the Korg N264 and N364: search, rename, reorder, copy between banks, undo and redo, diff against the loaded state.
- Files: `.syx`, KORG5 `.PCG` and `.EXL` open and save, CSV export of patch names. A saved `.syx` or `.PCG` is parsed again and logged as PASS or FAIL.
- Program and combination editor with envelope graphs and 47 effect types; a parameter whose offset is not confirmed is locked instead of guessed.
- MIDI: receiving Program, Combination and All-Data dumps, sending All-Data and waiting for the ACK, live edit with MIDI-learn, a SysEx monitor. The native MIDI addon is optional; without it the app works as a file librarian.

The README describes each of these in detail.

## What is verified, and how

| Check | Result |
|---|---|
| `npm test` (Vitest), Windows 11, Node 24.18 | 64 tests in 14 files, all passed, none skipped |
| `npm run typecheck`, `npm run lint`, `npm run build` | clean |
| CI | typecheck and tests on Linux; compile on macOS and Windows |
| gitleaks 8.30.1 on the tree and the full history | no findings |
| Protocol facts marked `confirmed` in [SYSEX.md](SYSEX.md) | checked by the author on a real N364 (framing, 7-bit packing, block sizes, All-Data layout, a few parameters); the captures themselves are not in the repository |

## Known limits

- The rest of the parameter map comes from Korg X3 documentation and is tagged `x3-crossref` or `todo`; it has not been checked on a real N364.
- Saving a `.PCG` writes programs, combinations and their name directories; the Global and Drum sections are written as zeros. `patchPcgInPlace()` keeps them intact but is not wired to the UI and has no test yet.
- Not verified: macOS builds (dmg, zip, signing), the NSIS installer, Linux, and a live N364 session with the current Electron 45 build.
- The native MIDI addon ships as prebuilt binaries; building it from source was not tried.
- The init program and init combination templates in `src/shared/korg/patchGen.ts` (164 and 136 bytes) were read from a Korg factory file; see [THIRD_PARTY_NOTICES.md](../THIRD_PARTY_NOTICES.md).
- `npm audit` reports advisories in build-time tooling (`tar` and `minimatch` inside electron-builder) that only matter when packaging.

## Not done

- No published release or installer; the roadmap is in [ROADMAP.md](ROADMAP.md).
- Host-initiated dump requests, the Global and Drum dump formats and single-bank `0x4C` / `0x4D` header details still need captures from the synth.

## Data kept outside git

Korg factory data, hardware captures (`test/fixtures/`) and the third-party `pcg.h` are not redistributed and are listed in `.gitignore`.
