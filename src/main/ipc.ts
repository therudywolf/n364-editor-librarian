/** Main-process IPC handlers. The renderer can only reach the channels below. */

import { ipcMain, dialog, BrowserWindow } from 'electron';
import { readFile, writeFile } from 'node:fs/promises';
import { basename } from 'node:path';
import { Channels, Events } from '../shared/ipc';
import type {
  MidiPorts,
  OpenedFile,
  ParamChange,
  ReceivedDump,
  SendQueueItem,
} from '../shared/ipc';
import { isKorgN364 } from '../shared/korg/sysex';
import { MidiService } from './midi/MidiService';

let midi: MidiService | null = null;

function service(): MidiService {
  if (!midi) midi = new MidiService();
  return midi;
}

async function openKorgFiles(multiSelections: boolean): Promise<OpenedFile[]> {
  const res = await dialog.showOpenDialog({
    filters: [
      { name: 'SysEx / Korg', extensions: ['syx', 'exl', 'pcg'] },
      { name: 'All files', extensions: ['*'] },
    ],
    properties: multiSelections ? ['openFile', 'multiSelections'] : ['openFile'],
  });
  if (res.canceled || res.filePaths.length === 0) return [];
  return Promise.all(
    res.filePaths.map(async (path) => {
      const buf = await readFile(path);
      return { name: basename(path), bytes: Array.from(buf) };
    }),
  );
}

export function registerIpc(): void {
  const svc = service();

  svc.onMessage((bytes, deltaTime) => {
    // A Korg N364 frame's function code lives at byte index 4; -1 otherwise.
    const func = isKorgN364(Uint8Array.from(bytes)) ? bytes[4] : -1;
    const dump: ReceivedDump = { bytes, func, source: 'device' };
    for (const win of BrowserWindow.getAllWindows()) {
      win.webContents.send(Events.midiMessage, { bytes, deltaTime });
      win.webContents.send(Events.midiDump, dump);
    }
  });

  ipcMain.handle(Channels.midiListPorts, (): MidiPorts => svc.listPorts());
  ipcMain.handle(Channels.midiOpenInput, (_e, index: number) => svc.openInput(index));
  ipcMain.handle(Channels.midiOpenOutput, (_e, index: number) => svc.openOutput(index));
  ipcMain.handle(Channels.midiClose, () => svc.closeAll());
  ipcMain.handle(Channels.midiSend, (_e, bytes: number[]) => svc.send(bytes));
  ipcMain.handle(Channels.midiSendQueue, async (event, items: SendQueueItem[]) => {
    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      const isLast = i === items.length - 1;
      // Floor the inter-message wait at the caller's delay (default 120 ms), but
      // for large messages stretch it to the wire-drain time so a slow DIN-MIDI
      // port finishes clocking the bytes out before we send the next one. Small
      // messages drain in well under 120 ms, so this preserves existing behavior.
      const minDelayMs = item.delayMs ?? 120;
      // Resolve early on a 0x23 ACK when an input is open (and report a 0x24 NAK
      // as a failure). Only worth awaiting for the bulk dumps that actually elicit
      // a load acknowledgement; tiny messages just drain.
      const awaitAck = svc.inputOpen && svc.drainMsFor(item.bytes.length) > minDelayMs;

      const result = await svc.sendAndDrain(item.bytes, {
        awaitAck,
        // Don't drain after the final message — nothing follows it. We still wait
        // for an ACK on the last item so we can surface a NAK as a failure.
        minDelayMs: isLast ? 0 : minDelayMs,
      });

      const nak = result.ack === 'nak';
      const ok = result.ok && !nak;
      event.sender.send(Events.midiSendProgress, {
        index: i,
        total: items.length,
        label: item.label,
        ok,
      });
      if (!ok) return false;
    }
    return true;
  });

  ipcMain.handle(Channels.fileOpenSyx, async () => (await openKorgFiles(false))[0] ?? null);
  ipcMain.handle(Channels.fileOpenSyxMany, async () => openKorgFiles(true));

  ipcMain.handle(
    Channels.fileSaveSyx,
    async (_e, bytes: number[], suggestedName?: string) => {
      const res = await dialog.showSaveDialog({
        defaultPath: suggestedName ?? 'dump.syx',
        filters: [{ name: 'SysEx', extensions: ['syx'] }],
      });
      if (res.canceled || !res.filePath) return null;
      await writeFile(res.filePath, Buffer.from(bytes));
      return res.filePath;
    },
  );

  // Send a full All-Data (0x50) dump to the synth (host -> synth). A ~75 KB dump
  // takes ~24 s to clock out at 31250 baud and `sendMessage` returns immediately,
  // so we keep the output settled for the wire-drain time and, when an input is
  // open, resolve early on a 0x23 ACK (reporting a 0x24 NAK as failure).
  ipcMain.handle(Channels.midiSendAllData, async (_e, bytes: number[]) => {
    const result = await svc.sendAndDrain(bytes, { awaitAck: svc.inputOpen });
    return result.ok && result.ack !== 'nak';
  });

  // Send a realtime single-parameter change (host -> synth).
  ipcMain.handle(Channels.midiParamChange, (_e, change: ParamChange) =>
    svc.send(change.bytes),
  );

  // Export the in-memory library to a user-chosen .PCG/.EXL path.
  ipcMain.handle(
    Channels.fileExportPcg,
    async (_e, bytes: number[], suggestedName?: string) => {
      const res = await dialog.showSaveDialog({
        defaultPath: suggestedName ?? 'library.pcg',
        filters: [{ name: 'Korg Container', extensions: ['pcg', 'exl'] }],
      });
      if (res.canceled || !res.filePath) return null;
      await writeFile(res.filePath, Buffer.from(bytes));
      return res.filePath;
    },
  );

  // Generic text save (CSV/TXT) to a user-chosen path.
  ipcMain.handle(
    Channels.fileSaveText,
    async (_e, text: string, suggestedName: string) => {
      const res = await dialog.showSaveDialog({
        defaultPath: suggestedName,
        filters: [{ name: 'Text', extensions: ['csv', 'txt'] }],
      });
      if (res.canceled || !res.filePath) return null;
      await writeFile(res.filePath, text, 'utf8');
      return res.filePath;
    },
  );

  // Generic byte save (e.g. .EXL) to a user-chosen path.
  ipcMain.handle(
    Channels.fileSaveBytes,
    async (_e, bytes: number[], suggestedName: string, extensions: string[]) => {
      const res = await dialog.showSaveDialog({
        defaultPath: suggestedName,
        filters: [{ name: 'File', extensions }],
      });
      if (res.canceled || !res.filePath) return null;
      await writeFile(res.filePath, Buffer.from(bytes));
      return res.filePath;
    },
  );
}

export function disposeIpc(): void {
  midi?.dispose();
  midi = null;
}
