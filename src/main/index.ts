/** Electron main entry: creates a hardened window and wires IPC. */

import { app, BrowserWindow, shell } from 'electron';
import { join } from 'node:path';
import { registerIpc, disposeIpc } from './ipc';

const isDev = !app.isPackaged;

function createWindow(): void {
  const win = new BrowserWindow({
    width: 1320,
    height: 820,
    minWidth: 1080,
    minHeight: 600,
    show: false,
    title: 'N364 Editor & Librarian',
    backgroundColor: '#15171b',
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
    },
  });

  win.once('ready-to-show', () => win.show());

  // Security: deny popups and block navigation to anything but our renderer.
  win.webContents.setWindowOpenHandler(({ url }) => {
    void shell.openExternal(url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (event) => {
    const devUrl = process.env['ELECTRON_RENDERER_URL'];
    if (devUrl && event.url.startsWith(devUrl)) return;
    event.preventDefault();
  });

  const devUrl = process.env['ELECTRON_RENDERER_URL'];
  if (isDev && devUrl) void win.loadURL(devUrl);
  else void win.loadFile(join(__dirname, '../renderer/index.html'));
}

app.whenReady().then(() => {
  registerIpc();
  createWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  disposeIpc();
  if (process.platform !== 'darwin') app.quit();
});
