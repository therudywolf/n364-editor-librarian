# Korg N264 / N364 — System Exclusive Specification

> Authoritative, machine-usable protocol reference for this project. Every claim
> is tagged **CONFIRMED** (observed in real N264/N364 data or the N364 Reference
> Guide) or **X3-CROSSREF** (taken from the Korg X3 / 0-series family, which
> shares the engine and model ID — _must be validated against an N364_).
>
> The runtime implementation of everything below lives in
> [`src/shared/korg/`](../src/shared/korg). Keep this document and that code in
> sync.

Source of the parameter tables (offsets, ranges, effect layouts): transcribed by hand from `pcg.h` by Peter Lazarus (freeware), see [THIRD_PARTY_NOTICES.md](../THIRD_PARTY_NOTICES.md); only protocol facts were taken.

## 1. Device family

The N264 (76-key) and N364 (61-key) are 1996 AI²-synthesis ROMplers. They share
their MIDI exclusive **model ID `0x35`** and SysEx protocol with the Korg
**X2 / X3 / X5(D)** "0-series". Where N364-specific documentation is missing, the
X3 Reference Guide is the closest authority. _(Sound on Sound's 1996 review notes
the N364 uses the X5DR chipset and X3 sequencer, and that the X3 manual was
"completely adequate" for it.)_

## 2. Message framing — CONFIRMED

```
F0 42 3n 35 <func> [ data ... ] F7
```

| Byte    | Value             | Meaning                                            |
| ------- | ----------------- | -------------------------------------------------- |
| `F0`    | —                 | SysEx start                                        |
| `42`    | Korg              | Manufacturer ID                                    |
| `3n`    | `0x30`–`0x3F`     | `0x30 \| globalChannel` (channel 1 → `0x30`)       |
| `35`    | model             | N264 / N364 (also X2 / X3 / X5D)                   |
| `<func>`| see §3            | Function code                                      |
| `data`  | 7-bit             | Payload (bulk dumps are bit-bucket packed, §4)     |
| `F7`    | —                 | End of exclusive                                   |

Implemented in [`constants.ts`](../src/shared/korg/constants.ts) /
[`sysex.ts`](../src/shared/korg/sysex.ts) (`buildFrame`, `parseFrame`,
`isKorgN364`).

Confirmed by real dumps on sysexdb.com (e.g. `F0 42 30 35 4C …`, `… 4D …`,
`… 48 …`, `… 50 …`) and the X3 Reference Guide p.190.

## 3. Function codes

| Hex    | Name (constant)            | Dir          | Status      | Notes |
| ------ | -------------------------- | ------------ | ----------- | ----- |
| `0x4C` | `PROGRAM_PARAM_DUMP`       | synth → host | CONFIRMED   | All-program bank dump. Real dumps begin with the first program's ASCII name. |
| `0x4D` | `COMBI_PARAM_DUMP`         | synth → host | CONFIRMED   | All-combination bank dump. |
| `0x48` | `SEQUENCE_DATA_DUMP`       | synth → host | CONFIRMED   | All sequence/song data. |
| `0x50` | `ALL_DATA_DUMP`            | both         | CONFIRMED   | Global + drum + combi + program in one block. 3-byte header then one packed stream, §13. |
| `0x51` | `GLOBAL_DATA_DUMP`         | synth → host | X3-CROSSREF | |
| `0x52` | `DRUM_DATA_DUMP`           | synth → host | X3-CROSSREF | |
| `0x56` | `ALL_PATTERN_DUMP?`        | synth → host | CONFIRMED-OBSERVED | Emitted by the synth right after the `0x50` All-Data dump (2933 B on wire). Unpacked body begins `…52 50 50…` ("RPP" → RPPR). Exact contents TODO. |
| `0x40` | `CURRENT_PROGRAM_DUMP?`    | synth → host | CONFIRMED-OBSERVED | Emitted on entering Program-Edit (~194 B); body starts with the program name. Likely the current/edit-buffer program. |
| `0x41` | `PARAM_CHANGE`             | host ↔ synth | CONFIRMED    | Realtime single-parameter edit, §6. The synth TRANSMITS one per edit (`41 pLSB pMSB vLSB vMSB`), so live values can be read back; param numbers are an internal address (not the byte offset) — map per control. |
| `0x4E` | `MODE_CHANGE`              | host ↔ synth | CONFIRMED    | Set/observe Program/Combi/Seq/Global/Disk mode, §5. Synth transmits it on a front-panel mode change (saw `4E 06` = Global). |
| `0x23` | `DATA_LOAD_COMPLETED`      | synth → host | CONFIRMED    | ACK — the synth replies `0x23` after accepting a host-sent `0x50` load. |
| `0x24` | `DATA_LOAD_ERROR`          | synth → host | X3-CROSSREF | NAK. |
| `0x21` | `WRITE_COMPLETED`          | synth → host | X3-CROSSREF | |
| `0x22` | `WRITE_ERROR`              | synth → host | X3-CROSSREF | |
| `0x26` | `FORMAT_ERROR`             | synth → host | X3-CROSSREF | Malformed message rejected. |

## 4. Bit-bucket 7-bit packing — CONFIRMED

Bulk dump payloads are packed so every transmitted byte is 7-bit. Data is grouped
into blocks of up to 8 bytes:

```
[ bucket ][ d0 ][ d1 ] ... [ d6 ]
```

`bucket` carries the MSB (bit 7) of each following data byte: **bit `i` of
`bucket` (i = 0..6) → bit 7 of `di`** (low-bit-first). Each `di` is transmitted
with only its low 7 bits.

Worked example from the **N264/N364 Pitstop Developer Corner** (this is the
project's canonical test vector, see [`packing.test.ts`](../test/packing.test.ts)):

```
unpack( 02 07 7F 00 00 00 00 00 ) === 07 FF 00 00 00 00 00
        └bucket               bit1 set → d1 (0x7F) gets MSB → 0xFF
```

Implemented in [`packing.ts`](../src/shared/korg/packing.ts) (`packKorg`,
`unpackKorg`).

## 5. Mode change — X3-CROSSREF

```
F0 42 3n 35 4E 0m 00 F7
```

`m`: 0 Combi · 1 Combi-Edit · 2 Program · 3 Program-Edit · 4 Seq · 5 Seq-Edit ·
6 Global · 7 Disk. See `Mode` in [`constants.ts`](../src/shared/korg/constants.ts),
`buildModeChange` in [`sysex.ts`](../src/shared/korg/sysex.ts).

## 6. Parameter change (realtime edit) — CONFIRMED

```
F0 42 3n 35 41 pLSB pMSB vLSB vMSB F7
```

Parameter number and value are **14-bit little-endian** (LSB first). **CONFIRMED
both directions on a real N364:** the synth TRANSMITS one per front-panel edit, and
ACCEPTS host-sent ones to change the current edit buffer in real time (sending
`41 19 00 vv 00` audibly sweeps the filter — **VDF Cutoff = param 25 (0x19)**).
`buildParamChange` in [`sysex.ts`](../src/shared/korg/sysex.ts); `change` fields in
[`paramMap.ts`](../src/shared/korg/paramMap.ts). The app also has an in-app
**MIDI-learn** (wiggle a control with the synth's inc/dec buttons → it binds the
number).

Notes from hardware:
- **The synth only ACCEPTS a PARAM_CHANGE in the matching EDIT mode** — Program
  params need **PROGRAM_EDIT** (mode 3), combi params **COMBINATION_EDIT** (mode 1);
  in any other mode it replies **`0x26` FORMAT_ERROR**. The app therefore sends a
  `MODE_CHANGE` (which the synth ACKs with `0x23`) to the right edit mode when Live
  Edit is turned on. (Confirmed: `4E 02`→Program ACKs but param-change still errors;
  `4E 03`→Program-Edit then param-change ACKs.)
- The param NUMBER is an internal address, **not** the byte offset (cutoff is
  byte 50/97 but realtime param 25).
- The synth's continuous **VALUE slider** transmits as param **1** (its raw
  0..16383 position), not the edited control's number — use **inc/dec / dial** to
  learn a control's real number.
- Observed group `0x39..0x3f` (57..63) ≈ the **VDA EG** (attack..release); `57`
  (0x39) ≈ VDA EG Attack (by ear) — treat as a hypothesis until MIDI-learned.

## 7. Checksum — formula HIGH-CONFIDENCE, coverage TO CONFIRM

Standard Korg bulk checksum:

```
checksum = (0x80 - (sum(dataBytes) & 0x7F)) & 0x7F      // == (-sum) & 0x7F
```

so `(sum(dataBytes) + checksum) % 128 === 0`. **Update from the live `0x50` capture
(§13):** the All-Data dump body does **not** end in a byte matching this formula
over the body, i.e. there is no single trailing whole-message checksum. A per-section
checksum is still possible but unconfirmed. Treat bulk-dump checksum as **absent /
unverified**; re-send captured messages verbatim and rely on export→re-parse
self-verification rather than synthesising a checksum, until a `0x4C`/`0x4D` capture
settles it. `korgChecksum` / `verifyChecksum` in
[`checksum.ts`](../src/shared/korg/checksum.ts) stay available but optional.

## 8. Patch names & block sizes

- **Program / Combination name:** offset `0`, **10 bytes**, 7-bit ASCII,
  space-padded. **CONFIRMED** (ASCII names visible directly in sysexdb.com dumps,
  e.g. `Hyper:W`; consistent with the X3 PCG layout).
- **Program block stride:** `164` bytes — **CONFIRMED** (Korg preload PCG +
  live N364 dump; see §13).
- **Combination block stride:** `136` bytes — **CONFIRMED** (Korg preload PCG +
  live N364 dump; the captured combi blocks are byte-identical to `PRELOAD.PCG`).
- Bulk dump bodies carry a small **packed-body header** before the bit-bucket
  stream (the parser must skip it, else names decode as `FirstL gh`). The header
  length is dump-type specific: the captured **ALL DATA (`0x50`)** dump uses a
  **3-byte** header (§13); Program/Combination (`0x4C`/`0x4D`) bank dumps use a
  1-byte header (X3-CROSSREF — confirm by capturing a `0x4C` dump).

The full byte-level parameter map (oscillator / VDF filter / VDA / EG / LFO /
effects offsets) is only partially known and is the main reverse-engineering task
(§10). The map is data-driven in [`paramMap.ts`](../src/shared/korg/paramMap.ts);
extend it rather than hard-coding offsets elsewhere.

## 9. File & container formats

- **`.syx`** — raw concatenated SysEx messages. Parsed by
  [`syxFile.ts`](../src/shared/library/syxFile.ts) (`parseSyx` / `serializeSyx`).
- **`.EXL`** — Korg "KORG5" SysEx wrapper: 18-byte header
  (`"KORG5"` + file-type byte + padding + 2-byte LE length) then raw SysEx.
- **`.PCG`** — binary bank container (directory of names, then program /
  combination / drum / global sections). Only partially documented; full parsing
  is a ROADMAP item. [`pcgFile.ts`](../src/shared/library/pcgFile.ts) currently
  detects the `KORG5` magic and extracts any embedded SysEx.

## 10. Reliability / buffering — IMPORTANT

RtMidi (used by `@julusian/midi`) has a **compile-time incoming SysEx buffer**
(`RT_SYSEX_BUFFER_SIZE`, historically 1024 bytes). Incoming bulk dumps larger
than the buffer can be **silently truncated**, and on ALSA (Linux) fast senders
can drop ~2–3 KB. Mitigations: prefer dumps initiated _from the synth_, send
large loads in chunks with a short delay, and wait for the `0x23` ACK before the
next bank. The [`SysExAssembler`](../src/main/midi/sysexAssembler.ts) only
stitches split callbacks; it cannot recover buffer-truncated data.

## 11. Practical operation flow

The most reliable, confirmed operations:

1. **Receive:** user triggers a MIDI data dump from the synth (Global / Disk) →
   editor captures `F0…F7`, decodes, and populates the library. _(This is how the
   public sysexdb.com dumps were produced.)_
2. **Send / load:** editor transmits a stored `.syx` back → synth loads it.
3. **Realtime edit:** `PARAM_CHANGE` (0x41) tweaks the current program.
4. **Mode:** `MODE_CHANGE` (0x4E) switches the synth's mode.

Host-initiated **dump requests** are exposed generically (`buildDumpRequest`) but
the exact request bytes for N364 are **TO CONFIRM**.

## 12. Sources

- Korg N264/N364 Reference Guide & Basic Guide — https://soundprogramming.net/synthesizers/korg/korg-n364/ (PDF mirrors); official: https://www.korg.com/us/support/download/manual/1/161/1811/
- Real N264/N364 SysEx dumps — https://www.sysexdb.com/korg/n-264
- N264/N364 Pitstop Developer Corner (packing example, PCG `.h`, SysEx tools) — https://pitstop.kenjin.net/developers.shtml
- Korg X3 Connexion (function table, PCG/EXL layout, parameter tables) — http://korgx3.free.fr/en/astuce2.php3
- JSynthLib `KorgX3Device` (GPL, protocol reference only) — https://github.com/jpcaruana/jsynthlib
- Sound on Sound, Korg N364 review (1996) — https://www.soundonsound.com/reviews/korg-n364

## 13. Captured ALL-DATA dump (`0x50`) — CONFIRMED on real N364

A genuine **All Data dump** captured from a hardware N364 over MIDI (Global →
MIDI Data Dump → All) is the project's first hardware fixture:
`test/fixtures/hw/n364-alldata-dump.syx` (the author's capture, not in the repository: Korg's factory data is not redistributed).
The synth carried the factory preload, so its contents can be cross-checked
against `PRELOAD.PCG`.

On-wire it is **two** back-to-back messages:

1. `F0 42 30 35 50 <74758 body bytes> F7` — the All-Data dump (74764 B total).
2. `F0 42 30 35 56 <…> F7` — a companion dump (2933 B), see `0x56` in §3.

Decoding the `0x50` message:

```
body = [ 00 00 00 ]            # 3-byte header (skip before unpacking)
        [ bit-bucket packed stream ]   # one continuous stream, NOT per-section
unpack(body[3:]) = 65410 raw bytes, laid out as:
    [0      .. 1708)   global + drum data
    [1708   .. 28908)  COMBINATIONS  200 × 136   (FirstLight … TheDentist)
    [28908  .. 61708)  PROGRAMS      200 × 164   (Hyper:Wave … [Jet Star])
    [61708  .. 65410)  trailing (drum-kit / sequence-ish; TODO)
```

**Verification:** the unpacked program section (200 × 164) and combi section
(200 × 136) are **byte-for-byte identical** to the corresponding `PRELOAD.PCG`
sections (`diffBytes = 0`). This independently confirms: the bit-bucket packing,
the 164/136 strides, name-at-offset-0, and that the on-wire dump and the `.PCG`
file carry the same patch bytes. Combi/program order here is *all combis then all
programs* (the `.PCG` interleaves bank A/B differently) — so re-parse by section,
do not assume PCG ordering. Note names may contain embedded `0x00`
(e.g. combi 4 = `World\0Bass`).

**Host → synth LOAD verified (CONFIRMED).** Re-sending this exact `.syx` back to
the N364 (a USB MIDI interface, OUT → synth IN) is accepted: the synth replies **`0x23`
DATA_LOAD_COMPLETED** for each message, and a fresh dump afterwards is
**byte-identical** to what was sent. Caveat: a ~75 KB SysEx takes ~25 s on the
31250-baud DIN wire and CoreMIDI sends async — keep the output port open for the
full drain or the transfer is truncated (see `scripts/midi-send.cjs`).

Still TODO from hardware: the `0x4C`/`0x4D` single-bank dump header (1 vs 3 bytes)
and checksum; the meaning of `0x56`; and per-parameter offsets (capture
one-knob-change dumps and diff against this baseline).
