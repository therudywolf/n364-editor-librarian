/**
 * MIDI backend wrapper around `@julusian/midi` (RtMidi). The native addon is an
 * OPTIONAL dependency and is loaded lazily inside a try/catch, so the app still
 * launches (with MIDI disabled) if it could not be installed/built.
 */

import { SysExAssembler } from './sysexAssembler';
import { Func, MODEL_N364, KORG_ID, SYSEX_START } from '../../shared/korg/constants';
import type { MidiPorts } from '../../shared/ipc';

type MessageCb = (bytes: number[], deltaTime: number) => void;

/** Korg DIN-MIDI runs at 31250 baud; each byte is framed as ~10 bits on the wire. */
const MIDI_BAUD = 31250;
const BITS_PER_BYTE = 10;

/** Result of awaiting a load acknowledgement from the synth. */
export type AckResult = 'ack' | 'nak' | 'timeout';

export interface SendAndDrainOptions {
  /**
   * If a MIDI input is open, resolve as soon as a load ACK (0x23) / NAK (0x24)
   * arrives instead of waiting out the full computed drain time.
   */
  awaitAck?: boolean;
  /** Cap on how long to wait for an ACK/NAK when `awaitAck` is set (ms). */
  ackTimeoutMs?: number;
  /** Lower bound for the drain wait (e.g. the caller's inter-message delay). */
  minDelayMs?: number;
}

export interface SendAndDrainResult {
  /** Whether `sendMessage` itself succeeded. */
  ok: boolean;
  /** Outcome of the ACK wait, when `awaitAck` was requested. */
  ack?: AckResult;
}

/**
 * Wire time (ms) needed to clock `byteCount` bytes out of a 31250-baud DIN-MIDI
 * port. A 75 KB All-Data dump is ~24 s, so the port must stay open this long
 * before the next message or the tail gets truncated.
 */
export function drainMsForBytes(byteCount: number): number {
  return Math.ceil((byteCount * BITS_PER_BYTE * 1000) / MIDI_BAUD);
}

interface NativeInput {
  getPortCount(): number;
  getPortName(i: number): string;
  openPort(i: number): void;
  closePort(): void;
  ignoreTypes(sysex: boolean, timing: boolean, activeSensing: boolean): void;
  on(event: 'message', cb: (deltaTime: number, message: number[]) => void): void;
}
interface NativeOutput {
  getPortCount(): number;
  getPortName(i: number): string;
  openPort(i: number): void;
  closePort(): void;
  sendMessage(bytes: number[]): void;
}
interface NativeMidi {
  Input: new () => NativeInput;
  Output: new () => NativeOutput;
}

function loadNative(): NativeMidi | null {
  try {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    return require('@julusian/midi') as NativeMidi;
  } catch {
    return null;
  }
}

function range(n: number): number[] {
  return Array.from({ length: n }, (_, i) => i);
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export class MidiService {
  private native = loadNative();
  private input: NativeInput | null = null;
  private output: NativeOutput | null = null;
  private cbs: MessageCb[] = [];
  private assembler = new SysExAssembler();
  private lastErrorMsg: string | null = null;
  /**
   * Pending waiters resolved when the next load ACK (0x23) / NAK (0x24) arrives.
   * `deliver` reports a real synth verdict; `cancel` is for shutdown (no verdict).
   */
  private ackWaiters: Array<{
    deliver: (r: 'ack' | 'nak') => void;
    cancel: () => void;
  }> = [];

  get available(): boolean {
    return this.native !== null;
  }

  /** Last port-open / send error message, or null if the last operation succeeded. */
  get lastError(): string | null {
    return this.lastErrorMsg;
  }

  onMessage(cb: MessageCb): void {
    this.cbs.push(cb);
  }

  listPorts(): MidiPorts {
    if (!this.native) return { inputs: [], outputs: [], available: false };
    const probeIn = new this.native.Input();
    const probeOut = new this.native.Output();
    const inputs = range(probeIn.getPortCount()).map((i) => ({ index: i, name: probeIn.getPortName(i) }));
    const outputs = range(probeOut.getPortCount()).map((i) => ({ index: i, name: probeOut.getPortName(i) }));
    probeIn.closePort();
    probeOut.closePort();
    return { inputs, outputs, available: true };
  }

  openInput(index: number): boolean {
    if (!this.native) {
      this.lastErrorMsg = 'MIDI backend unavailable';
      return false;
    }
    this.closeInput();
    try {
      const input = new this.native.Input();
      // CRITICAL: enable SysEx (the backend ignores it by default).
      input.ignoreTypes(false, true, true);
      input.on('message', (deltaTime, message) => {
        for (const frame of this.assembler.push(message)) {
          this.dispatchAck(frame);
          for (const cb of this.cbs) cb(frame, deltaTime);
        }
      });
      input.openPort(index);
      this.input = input;
      this.lastErrorMsg = null;
      return true;
    } catch (err) {
      this.input = null;
      this.lastErrorMsg = err instanceof Error ? err.message : String(err);
      return false;
    }
  }

  openOutput(index: number): boolean {
    if (!this.native) {
      this.lastErrorMsg = 'MIDI backend unavailable';
      return false;
    }
    this.closeOutput();
    try {
      const output = new this.native.Output();
      output.openPort(index);
      this.output = output;
      this.lastErrorMsg = null;
      return true;
    } catch (err) {
      this.output = null;
      this.lastErrorMsg = err instanceof Error ? err.message : String(err);
      return false;
    }
  }

  send(bytes: number[]): boolean {
    if (!this.output) return false;
    try {
      this.output.sendMessage(bytes);
      this.lastErrorMsg = null;
      return true;
    } catch (err) {
      this.lastErrorMsg = err instanceof Error ? err.message : String(err);
      return false;
    }
  }

  /** True when a MIDI input is open and could deliver an ACK/NAK. */
  get inputOpen(): boolean {
    return this.input !== null;
  }

  /** Wire-drain time (ms) for a given message length at DIN-MIDI baud. */
  drainMsFor(byteCount: number): number {
    return drainMsForBytes(byteCount);
  }

  /**
   * If a frame is a Korg N364 load ACK (0x23) or error NAK (0x24), resolve every
   * pending {@link waitForAck} promise with the outcome. Other frames are ignored.
   */
  private dispatchAck(frame: number[]): void {
    if (this.ackWaiters.length === 0) return;
    // Frame: F0 42 3n 35 <func> ... F7 — func is byte index 4.
    if (
      frame.length < 6 ||
      frame[0] !== SYSEX_START ||
      frame[1] !== KORG_ID ||
      frame[3] !== MODEL_N364
    ) {
      return;
    }
    const func = frame[4];
    if (func !== Func.DATA_LOAD_COMPLETED && func !== Func.DATA_LOAD_ERROR) return;
    const result: 'ack' | 'nak' = func === Func.DATA_LOAD_COMPLETED ? 'ack' : 'nak';
    const waiters = this.ackWaiters;
    this.ackWaiters = [];
    for (const w of waiters) w.deliver(result);
  }

  /**
   * Await the next load ACK (0x23) or NAK (0x24) from the synth, resolving to
   * `'timeout'` if neither arrives within `timeoutMs`. Resolves immediately to
   * `'timeout'` when no input is open (nothing can deliver the reply).
   */
  waitForAck(timeoutMs: number): Promise<AckResult> {
    if (!this.input) return Promise.resolve('timeout');
    return new Promise<AckResult>((resolve) => {
      let done = false;
      const finish = (r: AckResult): void => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        resolve(r);
      };
      const waiter = {
        deliver: (r: 'ack' | 'nak'): void => finish(r),
        cancel: (): void => finish('timeout'),
      };
      this.ackWaiters.push(waiter);
      const timer = setTimeout(() => {
        // Drop our waiter so a late reply doesn't resolve a stale promise.
        this.ackWaiters = this.ackWaiters.filter((w) => w !== waiter);
        finish('timeout');
      }, timeoutMs);
    });
  }

  /**
   * Send `bytes` and keep the output settled long enough for the wire to drain.
   *
   * For large bulk dumps the native backend returns from `sendMessage`
   * immediately while CoreMIDI/RtMidi clocks the bytes out asynchronously over
   * tens of seconds; sending the next message too soon truncates the tail. This
   * waits at least the computed wire-drain time (or `minDelayMs`, whichever is
   * larger). When `awaitAck` is set and an input is open, it resolves early on a
   * 0x23 ACK / 0x24 NAK (capped by `ackTimeoutMs`), surfacing the synth's verdict.
   */
  async sendAndDrain(
    bytes: number[],
    opts: SendAndDrainOptions = {},
  ): Promise<SendAndDrainResult> {
    const drainMs = Math.max(drainMsForBytes(bytes.length), opts.minDelayMs ?? 0);

    if (opts.awaitAck && this.input) {
      // Arm the ACK wait BEFORE sending so a fast reply can't be missed, but bound
      // it by the drain time: a real ACK only comes after the synth has received
      // the whole dump, so the wire-drain time is the floor for the timeout.
      const ackTimeout = Math.max(drainMs, opts.ackTimeoutMs ?? drainMs) + 2000;
      const ackPromise = this.waitForAck(ackTimeout);
      const ok = this.send(bytes);
      if (!ok) return { ok: false, ack: 'timeout' };
      const ack = await ackPromise;
      if (ack === 'timeout') {
        // No verdict in time — fall back to a plain drain so the caller still
        // leaves the wire settled before the next message.
        await sleep(drainMs);
      }
      return { ok: true, ack };
    }

    const ok = this.send(bytes);
    if (!ok) return { ok: false };
    await sleep(drainMs);
    return { ok: true };
  }

  closeInput(): void {
    try {
      this.input?.closePort();
    } catch {
      /* ignore */
    }
    this.input = null;
    this.assembler.reset();
    // Cancel any in-flight ACK waiters so callers awaiting a reply don't hang.
    const waiters = this.ackWaiters;
    this.ackWaiters = [];
    for (const w of waiters) w.cancel();
  }

  closeOutput(): void {
    try {
      this.output?.closePort();
    } catch {
      /* ignore */
    }
    this.output = null;
  }

  closeAll(): void {
    this.closeInput();
    this.closeOutput();
  }

  dispose(): void {
    this.closeAll();
    this.cbs = [];
  }
}
