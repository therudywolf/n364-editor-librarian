/**
 * Reassembles complete SysEx frames (F0 .. F7) from the MIDI backend.
 *
 * `@julusian/midi` normally delivers each complete message in a single callback,
 * but we buffer defensively in case a SysEx arrives split across callbacks. Note
 * that this CANNOT recover data lost to RtMidi's compile-time input buffer limit
 * (RT_SYSEX_BUFFER_SIZE) — for very large bulk dumps increase the backend buffer.
 * See docs/SYSEX.md ("Reliability / buffering").
 *
 * The push() logic is a byte-scan state machine that mirrors `splitSysEx`
 * semantics: every incoming byte is inspected. `0xF0` opens a frame, `0xF7`
 * closes and emits it. Bytes that appear after an emitted `0xF7` within the same
 * callback are carried into the next frame, so a single callback may yield
 * multiple complete frames. Bytes seen before any `0xF0` (when not buffering) are
 * stray and ignored.
 */
export class SysExAssembler {
  private buffer: number[] = [];
  private inSysex = false;

  /** Feed one backend message; returns zero or more complete frames. */
  push(message: number[]): number[][] {
    const out: number[][] = [];

    for (let i = 0; i < message.length; i++) {
      const byte = message[i];

      if (!this.inSysex) {
        if (byte === 0xf0) {
          // Start of a new SysEx frame.
          this.inSysex = true;
          this.buffer = [byte];
        }
        // Otherwise: stray byte before any F0 — ignore it.
        continue;
      }

      // Currently inside a SysEx frame.
      if (byte === 0xf0) {
        // A new start-of-exclusive arrived before the previous frame closed:
        // the previous (incomplete) frame is corrupt — drop it and restart.
        this.buffer = [byte];
        continue;
      }

      this.buffer.push(byte);

      if (byte === 0xf7) {
        // End of exclusive — emit the complete F0..F7 frame and keep scanning
        // any bytes that follow within this same callback.
        out.push(this.buffer);
        this.buffer = [];
        this.inSysex = false;
      }
    }

    return out;
  }

  reset(): void {
    this.buffer = [];
    this.inSysex = false;
  }
}
