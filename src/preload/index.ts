/** Preload bridge: exposes a minimal, typed `window.api` to the renderer. */

import { contextBridge, ipcRenderer } from 'electron';
import { Channels, Events } from '../shared/ipc';
import type {
  RendererApi,
  IncomingMidi,
  ParamChange,
  ReceivedDump,
  SendQueueProgress,
} from '../shared/ipc';

const api: RendererApi = {
  listPorts: () => ipcRenderer.invoke(Channels.midiListPorts),
  openInput: (index) => ipcRenderer.invoke(Channels.midiOpenInput, index),
  openOutput: (index) => ipcRenderer.invoke(Channels.midiOpenOutput, index),
  closePorts: () => ipcRenderer.invoke(Channels.midiClose),
  send: (bytes) => ipcRenderer.invoke(Channels.midiSend, bytes),
  sendQueue: (items) => ipcRenderer.invoke(Channels.midiSendQueue, items),
  openSyxFile: () => ipcRenderer.invoke(Channels.fileOpenSyx),
  openSyxFiles: () => ipcRenderer.invoke(Channels.fileOpenSyxMany),
  saveSyxFile: (bytes, suggestedName) =>
    ipcRenderer.invoke(Channels.fileSaveSyx, bytes, suggestedName),
  onMidiMessage: (cb: (msg: IncomingMidi) => void) => {
    const listener = (_e: unknown, msg: IncomingMidi): void => cb(msg);
    ipcRenderer.on(Events.midiMessage, listener);
    return () => ipcRenderer.removeListener(Events.midiMessage, listener);
  },
  onSendProgress: (cb: (msg: SendQueueProgress) => void) => {
    const listener = (_e: unknown, msg: SendQueueProgress): void => cb(msg);
    ipcRenderer.on(Events.midiSendProgress, listener);
    return () => ipcRenderer.removeListener(Events.midiSendProgress, listener);
  },
  sendAllData: (bytes: number[]) => ipcRenderer.invoke(Channels.midiSendAllData, bytes),
  paramChange: (change: ParamChange) => ipcRenderer.invoke(Channels.midiParamChange, change),
  exportPcgFile: (bytes: number[], suggestedName?: string) =>
    ipcRenderer.invoke(Channels.fileExportPcg, bytes, suggestedName),
  saveTextFile: (text: string, suggestedName: string) =>
    ipcRenderer.invoke(Channels.fileSaveText, text, suggestedName),
  saveBytesFile: (bytes: number[], suggestedName: string, extensions: string[]) =>
    ipcRenderer.invoke(Channels.fileSaveBytes, bytes, suggestedName, extensions),
  onDump: (cb: (msg: ReceivedDump) => void) => {
    const listener = (_e: unknown, msg: ReceivedDump): void => cb(msg);
    ipcRenderer.on(Events.midiDump, listener);
    return () => ipcRenderer.removeListener(Events.midiDump, listener);
  },
};

contextBridge.exposeInMainWorld('api', api);
