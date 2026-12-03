# N264/N364 Program & Combination byte-offset map

Authoritative parameter layout for the 164-byte PROGRAM block and 136-byte
COMBINATION block, to drive [`paramMap.ts`](../../src/shared/korg/paramMap.ts).

## Sources (independently agree)

1. **`pcg.h`** — Peter Lazarus' `#pragma pack(1)` C struct for the N264/N364 PCG
   (the "Korg N264/N364 File Editor", 1998). The single best source: it defines
   PROGRAM/COMB/TIMBRE/OSC/EFFECT structs that sum to **exactly 164 / 136**.
   Artifact (live host dead; via Wayback): `pitstop.kenjin.net/files/software/pcgdef.zip`
   → `https://web.archive.org/web/20251208062745if_/https://pitstop.kenjin.net/files/software/pcgdef.zip`
2. **JSynthLib `KorgX3SingleEditor.java`** (GPL — facts only, never copy code):
   encodes the same offsets + min/max ranges. X3 program/combi layout is
   **identical** to N264/N364 (same engine; model byte `0x35` vs X3 `0x36`).
3. **Werner Van Belle** N264/N364 SysEx code (Pitstop `saveprogs.zip`) — confirms
   164-byte size + bit-bucket framing on real hardware.
4. **HARDWARE (this project):** a one-knob-change capture confirmed **VDF Cutoff at
   offset 50 (OSC1) and 97 (OSC2)** — exactly matching `pcg.h` (`Cutoff` at OSC
   base+10) and the 47-byte OSC sub-block stride. See `test/fixtures/hw/`.

## PROGRAM block (164 B) — name(0..9) + header(10..39) + OSC1(40..86) + OSC2(87..133) + filler(134) + EFFECT(135..163)

### Header (10..39, common to both oscillators)
| Off | Sz | Param | Range/enc |
|----|----|----|----|
| 0 | 10 | Program name (ASCII) | 10 chars (CONFIRMED) |
| 10 | 1 | OSC Mode | 0..2 Single/Double/Drum |
| 11 | 1 | Assign(bit0)/Hold(bit1) | bit-packed |
| 12 | 2 | OSC1 Multisound | 0..339 (16-bit LE) |
| 14 | 1 | OSC1 Octave | -2..+1 |
| 15 | 2 | OSC2 Multisound | 0..339 (16-bit LE) |
| 17 | 1 | OSC2 Octave | -2..+1 |
| 18 | 1 | Interval (OSC2 semis) | -12..+12 |
| 19 | 1 | Detune | -50..+50 |
| 20 | 1 | Delay start | 0..99 |
| 21 | 1 | Pitch EG Start Level | -99..+99 |
| 22 | 1 | Pitch EG Attack Time | 0..99 |
| 23 | 1 | Pitch EG Attack Level | -99..+99 |
| 24 | 1 | Pitch EG Decay Time | 0..99 |
| 25 | 1 | Pitch EG Release Time | 0..99 |
| 26 | 1 | Pitch EG Release Level | -99..+99 |
| 27 | 1 | Pitch EG Time-Vel sens | -99..+99 |
| 28 | 1 | Pitch EG Level-Vel sens | -99..+99 |
| 29 | 1 | Pitch-MG: waveform(b0-3)/OSC1(b5)/OSC2(b6)/KeySync(b7) | bit-packed |
| 30 | 1 | Pitch-MG Frequency | 0..99 |
| 31 | 1 | Pitch-MG Delay | 0..99 |
| 32 | 1 | Pitch-MG Intensity | 0..99 |
| 33 | 1 | AT → Pitch Bend range | -12..+12 |
| 34 | 1 | AT → VDF Cutoff | -99..+99 |
| 35 | 1 | AT → VDF MG Intensity | 0..99 |
| 36 | 1 | AT → VDA Amplitude | -99..+99 |
| 37 | 1 | JS → Pitch Bend range | -12..+12 |
| 38 | 1 | JS → VDF Cutoff (sweep) | -99..+99 |
| 39 | 1 | JS → VDF MG Intensity | 0..99 |

### OSC sub-block (47 B): OSC1 base = 40, OSC2 base = 87. Offsets below are `base + rel`.
| +rel | Param | Range | Note |
|----|----|----|----|
| +0 | Pitch EG Intensity | -99..+99 | |
| +1 | Pitch-MG waveform(b0-3)/KeySync(b7) | bit-packed | |
| +2 | Pitch-MG Frequency | 0..99 | |
| +3 | Pitch-MG Delay | 0..99 | |
| +4 | Pitch-MG Fade-In | 0..99 | |
| +5 | Pitch-MG Intensity | 0..99 | |
| +6 | Pitch-MG Keyboard Track | -99..+99 | |
| +7 | Pitch-MG AT mod int | 0..99 | |
| +8 | Pitch-MG JS mod int | 0..99 | |
| +9 | AT+JS freq-mod assign | 0..9 | |
| **+10** | **VDF Cutoff** | 0..99 | **HARDWARE-CONFIRMED (50/97)** |
| +11 | VDF kbd-track key | byte | |
| +12 | VDF Cutoff kbd track | bipolar | |
| +13 | VDF EG Intensity | -99..+99 | |
| +14 | VDF EG Time kbd track | byte | |
| +15 | VDF EG Time velocity | byte | |
| +16 | VDF EG Intensity velocity | byte | |
| +17 | VDF EG Attack Time | 0..99 | |
| +18 | VDF EG Attack Level | -99..+99 | |
| +19 | VDF EG Decay Time | 0..99 | |
| +20 | VDF EG Break Point | -99..+99 | |
| +21 | VDF EG Slope Time | 0..99 | |
| +22 | VDF EG Sustain Level | -99..+99 | |
| +23 | VDF EG Release Time | 0..99 | |
| +24 | VDF EG Release Level | -99..+99 | |
| +25 | VDA Oscillator Level | 0..99 | |
| +26 | VDA kbd-track key | byte | |
| +27 | VDA Amp kbd track | bipolar | |
| +28 | VDA Amp velocity | byte | |
| +29 | VDA EG Time kbd track | byte | |
| +30 | VDA EG Time velocity | byte | |
| +31 | VDA EG Attack Time | 0..99 | |
| +32 | VDA EG Attack Level | 0..99 | |
| +33 | VDA EG Decay Time | 0..99 | |
| +34 | VDA EG Break Point | 0..99 | |
| +35 | VDA EG Slope Time | 0..99 | |
| +36 | VDA EG Sustain Level | 0..99 | |
| +37 | VDA EG Release Time | 0..99 | |
| +38 | FEG kbd-track switch | flag | |
| +39 | FEG velocity switch | flag | |
| +40 | AEG kbd-track switch | flag | |
| +41 | AEG velocity switch | flag | |
| +42 | Effect send C/D level | byte | |
| +43 | Colour (drive) Intensity | byte | |
| +44 | Colour Velocity sense | byte | |
| +45 | Keyboard track mode | byte | |
| +46 | Pan Pot | byte | |

### EFFECT sub-block (29 B), base = 135
| Off | Param |
|----|----|
| 135 | Effect 1 Type (0..47) |
| 136 | Effect 2 Type (0..47) |
| 137 | Effect1 L routing |
| 138 | Effect1 R routing |
| 139 | Effect2 L routing |
| 140 | Effect2 R routing |
| 141 | Output 3 Pan |
| 142 | Output 4 Pan |
| 143 | Eio (placement/routing flags) |
| 144 | Effect1 params (8-B union, layout depends on E1Type) |
| 152 | Effect1 Dyn-Mod source |
| 153 | Effect1 Dyn-Mod amount |
| 154 | Effect2 params (8-B union) |
| 162 | Effect2 Dyn-Mod source |
| 163 | Effect2 Dyn-Mod amount |

The 8-byte `EFFECTOV` union has 47 type-dependent layouts (reverb time/hi-damp/
pre-delay; delay 16-bit times; chorus/flanger depth/speed; EQ hi/lo; distortion
drive/resonance; rotary speeds; …) — enumerate from `pcg.h` when wiring effects.

## COMBINATION block (136 B) = name(0..9) + filler(10) + EFFECT(11..39) + 8×TIMBRE(40..135)

EFFECT block is the same 29-byte `struct EFFECT` (base 11). Timbres start at 40,
12 bytes each: T1=40, T2=52, T3=64, T4=76, T5=88, T6=100, T7=112, T8=124.

### TIMBRE (12 B), offsets relative to timbre base
| +rel | Param |
|----|----|
| +0 | Program number |
| +1 | Output Level |
| +2 | Transpose |
| +3 | Detune |
| +4 | A/B Pan |
| +5 | Effect C/D send level |
| +6 | Key window Top |
| +7 | Key window Bottom |
| +8 | Velocity window Top |
| +9 | Velocity window Bottom |
| +10 | Control filter (MIDI filter flags) |
| +11 | Channel / Mode |

## Caveats (must respect in paramMap confidence)

- **No VDF resonance** and **no program-block portamento** exist (non-resonant
  filter; portamento is Global). Do not invent these fields.
- **Bipolar encoding unconfirmed** (two's-complement vs sign-magnitude vs +offset)
  — mark bipolar params' *encoding* `todo` until a one-knob capture settles it.
  Multisound is 16-bit, almost certainly LE (confirm).
- `pcg.h` author vouches for PROGRAM/COMB/TIMBRE/OSC/EFFECT positions; DRUM
  internals are explicitly unverified.
- `Eio`/routing bytes (137-143) named but bit meanings need a capture.

## Confidence mapping for paramMap.ts

- `confirmed`: names; 164/136 sizes; **VDF Cutoff @50/@97** (hardware).
- `x3-crossref`: every `pcg.h`+JSynthLib offset above (offset agreed by 2+ sources).
- `todo`: bipolar byte encodings, 16-bit endianness, EFFECTOV unions, combi/timbre
  ranges, routing/`Eio` bits.
