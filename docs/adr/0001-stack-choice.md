# ADR-0001: Technology stack

- **Status:** Accepted
- **Date:** 2026-05-31
- **Context:** Reference tool is MidiQuest (native desktop). The codebase must
  stay easy to extend (strict types and tests keep changes safe) and must build
  into installers for macOS and Windows.

## Decision

Build the app with **Electron + TypeScript + React**, with MIDI in the main
process via **`@julusian/midi`** (RtMidi), packaged by **electron-vite** +
**electron-builder**. All protocol logic lives in a pure, framework-free core.

## Options considered

| Option | Pros | Cons |
| ------ | ---- | ---- |
| **Electron + TS + React** (chosen) | Easiest to extend, with strict types and tests keeping changes safe; trivial cross-platform packaging; byte-level SysEx is simple in TS; richest UI for hundreds of parameters; huge ecosystem | Larger binaries (~100 MB); Electron security needs care (mitigated, see ARCHITECTURE) |
| Tauri + Rust (`midir`) | Tiny native binaries; smaller attack surface | Two languages raise the bar for contributors; fewer synth-editor references; fiddlier native MIDI bridge |
| JUCE (C++) | Industry standard; matches MidiQuest/KnobKraft/Ctrlr; native; can build VST/AU | Hardest to keep green in CI (CMake + Xcode + MSVC); slowest iteration |
| Python + PySide6 + `mido` | Fast prototyping; simple SysEx | Cross-platform packaging (PyInstaller) more fragile; less polished UI |

## Consequences

- Native MIDI is an **optional dependency** loaded in `try/catch`, so installs,
  tests, and app startup never hard-fail on a missing/native-build issue. The
  file librarian works without it.
- The pure core (`src/shared`) keeps the decision **reversible**: it could be
  reused behind a Tauri or JUCE shell, or compiled to WASM, without a rewrite.
- CI gates on typecheck + unit tests (Linux) and compilation on macOS + Windows;
  installer packaging runs on version tags.

## Revisit if

- A VST/AU plugin build becomes a hard requirement → reconsider JUCE.
- Binary size / memory becomes a primary constraint → reconsider Tauri.
