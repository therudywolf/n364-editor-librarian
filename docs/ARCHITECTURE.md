# Architecture

## Overview

An Electron desktop app split into three processes plus a pure, dependency-free
core that holds all the protocol logic.

```
┌─────────────────────────────────────────────────────────────┐
│ Renderer (React, sandboxed)                                  │
│   App.tsx → DeviceBar / LibraryView / ProgramEditor /        │
│             SysExMonitor                                     │
│   imports the pure core directly (parsing is side-effect-free)│
└───────────────▲─────────────────────────────┬───────────────┘
                │ window.api (contextBridge)   │ IPC events
┌───────────────┴─────────────────────────────▼───────────────┐
│ Preload (allow-list bridge) — src/preload/index.ts           │
└───────────────▲──────────────────────────────────────────────┘
                │ ipcRenderer.invoke / on  (fixed channels)
┌───────────────┴──────────────────────────────────────────────┐
│ Main (Node) — src/main                                        │
│   ipc.ts        typed handlers + file dialogs                 │
│   midi/MidiService.ts  @julusian/midi (optional native addon) │
│   midi/sysexAssembler.ts  stitch F0..F7 frames                │
└───────────────────────────────────────────────────────────────┘

         shared, pure, unit-tested core — src/shared
         ├─ korg/   constants, packing, checksum, sysex, parsers, paramMap
         └─ library/ syxFile, pcgFile
```

## Why the core is pure

`src/shared/**` imports nothing from Electron or Node. That means:

- **It is unit-testable anywhere** (Vitest runs it in plain Node), so CI verifies
  protocol correctness even when the native MIDI addon or a display is absent.
- The **renderer can parse SysEx directly** (no IPC round-trip for parsing), and
  the **main process** can use the same code for files.
- Porting the core to another shell (CLI, web, JUCE-via-WASM) stays possible.

Keep it that way: no `electron`/`node:*` imports under `src/shared`.

## Process responsibilities

- **Main** owns all OS access: MIDI ports (`@julusian/midi`), file dialogs, disk
  I/O. It is the only place allowed to touch the native addon.
- **Preload** exposes a single typed object `window.api` (see
  [`shared/ipc.ts`](../src/shared/ipc.ts)). The renderer can reach **only** the
  channels in `Channels`/`Events` — an explicit IPC allow-list.
- **Renderer** is sandboxed (`sandbox: true`, `contextIsolation: true`,
  `nodeIntegration: false`) and holds UI + parsing.

## Security posture

- Renderer sandbox + context isolation + no Node integration.
- IPC is an allow-list; the renderer cannot invoke arbitrary main code.
- `setWindowOpenHandler` denies popups; `will-navigate` blocks navigation away
  from the app; external links go to the system browser.
- A restrictive CSP is set in [`index.html`](../src/renderer/index.html).
- Native MIDI is an **optional dependency**, loaded in a `try/catch`; a failed or
  malicious build of it cannot crash app startup.
- Original code only — third-party GPL projects (JSynthLib) are used as _protocol
  references_, never copied.

## Data flow: receiving a dump

1. Synth sends `F0 42 3n 35 4C …` → `MidiService` (SysEx enabled via
   `ignoreTypes(false, …)`) → `SysExAssembler` yields a complete frame.
2. Main forwards bytes to the renderer over `midi:message`.
3. Renderer `parseSyx` → `parseFrame` → `unpackKorg` → `parsePrograms` → patches.
4. `LibraryView` lists patches; selecting one drives `ProgramEditor`.

## Build pipeline

`electron-vite` builds `main`, `preload`, and `renderer` into `out/`.
`electron-builder` packages `out/` into `.dmg`/`.zip` (mac) and NSIS `.exe`
(win), unpacking the native addon from the asar. See
[ADR-0001](adr/0001-stack-choice.md).
