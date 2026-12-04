'use strict';
/**
 * Electron main script for tools/make-screenshots.mjs: loads the built renderer
 * (out/), feeds it the demo All-Data dump through the same IPC event a real
 * synthesizer dump uses, and writes PNG files. No MIDI device is touched: the
 * IPC handlers are stubs and the port list is empty.
 *
 * Env: DEMO_DUMP (JSON file with the dump bytes), SHOTS_DIR (output folder).
 */
const { app, BrowserWindow, ipcMain } = require('electron');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const OUT = path.join(ROOT, 'out');
const SHOTS = process.env.SHOTS_DIR;
const DUMP = JSON.parse(fs.readFileSync(process.env.DEMO_DUMP, 'utf8'));
const WIDTH = 1280;
const HEIGHT = 830;

const stub = (ch, val) => ipcMain.handle(ch, () => val);
stub('midi:listPorts', { inputs: [], outputs: [], available: true });
for (const ch of ['midi:openInput', 'midi:openOutput', 'midi:send', 'midi:sendQueue', 'midi:sendAllData', 'midi:paramChange']) stub(ch, false);
stub('midi:close', undefined);
for (const ch of ['file:openSyx', 'file:saveSyx', 'file:exportPcg']) stub(ch, null);
stub('file:openSyxMany', []);

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

app.disableHardwareAcceleration();
app.commandLine.appendSwitch('force-device-scale-factor', '1');

app.whenReady().then(async () => {
  const errors = [];
  const win = new BrowserWindow({
    width: WIDTH,
    height: HEIGHT,
    useContentSize: true,
    show: false,
    webPreferences: {
      preload: path.join(OUT, 'preload/index.js'),
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      backgroundThrottling: false,
    },
  });
  win.webContents.on('console-message', (e) => {
    if (e.level === 'error') errors.push(e.message);
  });
  const run = (code) => win.webContents.executeJavaScript(code);
  const clickText = (selector, text) =>
    run(`(() => { const b = [...document.querySelectorAll(${JSON.stringify(selector)})].find(x => x.textContent.trim() === ${JSON.stringify(text)}); if (b) b.click(); return !!b; })()`);
  const shot = async (name) => {
    await sleep(900);
    const img = await win.webContents.capturePage();
    fs.writeFileSync(path.join(SHOTS, name), img.toPNG());
    console.log('wrote ' + name + ' ' + JSON.stringify(img.getSize()));
  };

  await win.loadFile(path.join(OUT, 'renderer/index.html'));
  await sleep(1200);
  win.webContents.send('midi:message', { bytes: DUMP, deltaTime: 0 });
  await sleep(2500);

  // Program A04 in the editor, Amp tab (envelope graph).
  await run(`(() => { const li = document.querySelectorAll('.patchlist li')[4]; if (li) li.click(); })()`);
  await sleep(1200);
  for (let i = 0; i < 3; i++) {
    await clickText('.segmented button', 'Filter');
    await sleep(700);
  }
  await shot('editor.png');

  // Librarian: the combinations list, bank B.
  await run(`(() => { const b = [...document.querySelectorAll('button')].find(x => x.textContent.trim().startsWith('Combis')); if (b) b.click(); })()`);
  await sleep(600);
  await run(`(() => { const b = [...document.querySelectorAll('button')].find(x => x.textContent.trim().startsWith('Bank B')); if (b) b.click(); })()`);
  await sleep(800);
  await run(`(() => { const li = document.querySelectorAll('.patchlist li')[6]; if (li) li.click(); })()`);
  await sleep(1000);
  await shot('librarian.png');

  if (errors.length) console.log('RENDERER_ERRORS:\n' + errors.join('\n'));
  app.quit();
});

setTimeout(() => { console.log('TIMEOUT'); app.exit(1); }, 60000);
