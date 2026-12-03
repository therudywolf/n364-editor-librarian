# Contributing

## Setup

```bash
npm ci             # needs Node 22.12+ (see .nvmrc)
npm run dev        # launch the app with hot reload
```

## Checks (run before every commit)

```bash
npm run typecheck  # tsc --noEmit
npm test           # vitest (pure core)
npm run lint       # eslint (non-gating but keep it clean)
npm run format     # prettier --write
```

CI runs `typecheck` + `test` on Linux and compiles on macOS + Windows.

## Conventions

- **Keep `src/shared/**` pure** — no `electron`/`node:*` imports. All protocol
  logic and parsing goes here so it stays unit-testable.
- **Parameter offsets are data, not code** — extend
  [`paramMap.ts`](../src/shared/korg/paramMap.ts); never hard-code offsets in
  components or parsers.
- **Tag confidence** on every protocol fact: `confirmed` / `x3-crossref` / `todo`
  (see [SYSEX.md](SYSEX.md)). Do not silently promote a guess to `confirmed`
  without a fixture or hardware check.
- **Tests for core changes** — anything touching packing/checksum/framing/parsing
  needs a test, ideally backed by a real fixture.
- Commit style: short imperative subject (`feat:`, `fix:`, `docs:`, `test:`),
  English.

## Adding a confirmed parameter (example workflow)

1. Capture a dump where you change exactly one parameter on the synth.
2. Diff the decoded (`unpackKorg`) payload to find the byte that changed.
3. Add/adjust the entry in `PROGRAM_PARAMS` with the offset, range, and (if it
   responds to realtime edits) its `change` number; set `confidence: 'confirmed'`.
4. Add a fixture-backed test.

## Licensing

PolyForm Noncommercial License 1.0.0 (see [LICENSE](../LICENSE) and [NOTICE](../NOTICE)).
By sending a contribution you agree that it is provided under the same licence.
Use third-party projects (JSynthLib, etc.) only as **protocol references** —
do not copy GPL/other-licensed code into this repository.
