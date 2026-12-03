# N264/N364 effects, global, drum, timbre-bits — research notes

What is known vs. still blocked for the EFFECT param unions, GLOBAL, DRUM, and the
two timbre bitfields. The N264/N364 share the Korg AI² engine + SysEx with
01/W → 03R/W → X2/X3 → X5 (model 0x35), so X3 docs apply.

## ✅ UPDATE — `pcg.h` retrieved (2026-06-14)

The authoritative `pcg.h` was fetched (Wayback). It is a third-party file and is
**not** kept in this repo (links in [N364_param_offsets.md](N364_param_offsets.md)). It **confirms** the PROG (164), OSC (47), TIMBRE (12),
COMB (136) and EFFECT (29) layouts byte-for-byte against our `paramMap.ts`, and
supplies the previously-missing structs:

- **EFFECTOV (effect-param unions)** — the 8-byte layout for all 47 effect types is
  now transcribed into [`src/shared/korg/effects.ts`](../../src/shared/korg/effects.ts)
  (reverb time/hi-damp/pre-delay/EQ; 16-bit stereo-delay L/R times + feedback;
  chorus/flanger depth/speed; distortion drive/hot-spot/resonance/out-level; EQ
  bands; rotary speeds; etc.). x3-crossref; byte signedness still unverified.
- **GLOBAL struct (33 B):** `masterTune, KeyTranspose, DamperPolarity,
  AssignablePedal, reserved[6], MainScaleType, MainScaleKey, UserScale[12],
  VelocityCurve, AfterTouchCurve, SubScaleType, SubScaleKey, reserve[5]`.
- **DRUM struct (7 B/key):** `InstNo, Key, Pan, Tune, Level, Decay, SentLevel`;
  two drum kits per bank (`DrumKitA1[60]`, `DrumKitA2[60]`). Author flags drums
  as the least-verified part.
- **TIMBRE +10 ControlFilter / +11 ChannelMode** are named but `pcg.h` does NOT
  break out the bit assignments — still needs a hardware one-bit capture.

**GLOBAL anchored (CONFIRMED 2026-06-14):** changing **Master Tune** moved exactly
**byte 0** of the dump's global region, so **GLOBAL starts at offset 0** of the
unpacked stream and `masterTune` @0 is hardware-confirmed. Map shipped as
[`src/shared/korg/globalMap.ts`](../../src/shared/korg/globalMap.ts) (other GLOBAL
fields are pcg.h offsets, anchored by that byte).

**Still to anchor (needs one drum-key change → dump):** the byte POSITION of the two
drum kits inside [33..1708). Field layout (DRUM, 7 B/key) is ready; the base offset
within the dump is the only unknown (Phase 4).

**Realtime (CONFIRMED 2026-06-14):** the synth transmits `0x41` PARAM_CHANGE on every
front-panel edit, and `0x40` (current-program dump) on entering Program-Edit — so
live values and (with mapping) realtime param numbers can be read straight off the
device for a future live-edit + MIDI-learn feature.

## PCG file section directory (CONFIRMED, from pcg2syx `korg_offsets.zig`)

The KORG5 PCG header (offset 0x10+) holds (u32 LE offset,size) pointers in this
order for all X3-family models:

| Header ptr offset | Section |
|---|---|
| 16 (0x10) | GLOBAL_A |
| 24 (0x18) | DRUMS_A |
| 32 (0x20) | COMBI_A |
| 40 (0x28) | PROGRAM_A |
| 48 (0x30) | DRUMS_B |
| 56 (0x38) | COMBI_B |
| 64 (0x40) | PROGRAM_B |

(Our own PRELOAD.PCG analysis matched: 2×2000 name dirs, then combi/prog 100×136 /
100×164 sections, with small global + 2×drum sections. See docs/SYSEX.md / pcgFile.)

## Effect engine — CONFIRMED architecture

47 effect algorithms selected by the Effect1/Effect2 Type byte: **#1–#37 single,
#38/#39 two-in-series, #40–#47 two-in-parallel** (0 = No Effect). The set is shared
across the whole AI²/AI family.

### 47 effect names (x3-crossref — APPROX, verify vs N364 reference guide appendix)

Wired into `paramMap.ts` as the effect-type dropdown options (index 0..47),
confidence `x3-crossref`. The count/split are confirmed; the exact index→name map
for #1–#37 still needs a verbatim check against the (image-only) X2/X3 Reference
Guide effect appendix or a hardware capture before being called `confirmed`:

0 No Effect · 1 Hall · 2 Ensemble Hall · 3 Concert Hall · 4 Room · 5 Large Room ·
6 Live Stage · 7 Wet Plate · 8 Dry Plate · 9 Spring Reverb · 10–12 Early Reflection
1–3 · 13 Stereo Delay · 14 Cross Delay · 15 Stereo Chorus · 16 Quadrature Chorus ·
17 Crossover Chorus · 18 Harmonic Chorus · 19 Stereo Flanger · 20 Crossover Flanger ·
21 Enhancer/Exciter · 22 Sub-mix Exciter · 23/24 Stereo Phaser 1/2 · 25 Phaser/Chorus ·
26 Rotary Speaker · 27 Auto Pan · 28 Tremolo · 29 Parametric EQ · 30 Stereo Distortion ·
31 Distortion+Wah · 32 Hyper Enhancer · 33 Distortion/Filter · 34/35 Multitap Delay 1/2 ·
36 Stereo Mod-Delay · 37 Auto-pan Delay · 38 Chorus→Delay · 39 Flanger→Delay ·
40–47 parallel Delay/Hall, Delay/Room, Delay/Chorus, Delay/Flanger, Delay/Distortion,
Delay/Rotary, Delay/Phaser, (OD/Dist+Amp).

## STILL BLOCKED — need pcg.h text or a hardware capture

These could NOT be retrieved (the pcg.h host and Wayback were not reachable from the machine used then;
official effect/global tables are image-only scanned PDFs):

1. **EFFECTOV 8-byte union** per effect type — the byte order/size/sign of the 8
   effect-param bytes (program offsets 144–151 / 154–161). Currently a generic
   8-byte `todo` block. Group-level param *names* are known (Reverb: time/hi-damp/
   pre-delay/EQ; Delay: 16-bit L/R times/feedback/hi-damp; Chorus: depth/speed/
   feedback; Distortion: drive/hot-spot/resonance/level) but not the byte layout.
2. **GLOBAL struct** — field offsets + block size (master tune ±, transpose ±,
   velocity/AT curves, global ch, local on/off, scale, SysEx/MIDI filters). Fields
   known to exist; offsets unknown.
3. **DRUM/DRUMKIT struct** — per-key fields (sample index, level, tune±, pan±, send,
   group), kit count, bytes/kit. pcg.h author flags drums unverified anyway.
4. **TIMBRE +10 Control Filter** (per-timbre MIDI receive-filter bitmask) and **+11
   Channel/Mode** (low nibble = MIDI channel, high bits = OFF/INT/EXT/BOTH mode) —
   the exact bit assignments.

### How to unblock
- Fetch pcg.h: `curl -L https://pitstop.kenjin.net/files/software/pcgdef.zip`
  (or Wayback `https://web.archive.org/web/20251208062745if_/https://pitstop.kenjin.net/files/software/pcgdef.zip`),
  unzip, read it locally (do not commit it: `.gitignore` skips `pcg.h`) → transcribe EFFECTOV/GLOBAL/DRUM offsets.
- Or capture one-knob-change dumps on hardware for the specific bytes and diff.
- Official effect table: Korg X2/X3 Reference Guide PDF (image-only; needs OCR):
  https://www.korg.com/us/support/download/manual/1/230/1697/
