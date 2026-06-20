// Electron main process.
// Responsibilities:
//   1. Create the BrowserWindow.
//   2. Discover pandoc on the user's PATH (fall back to a few common spots).
//   3. Expose IPC handlers: open files, save dialog, run pandoc, list formats, load/save settings.
//   4. Stream pandoc's stdout/stderr to the renderer in real time.

const { app, BrowserWindow, ipcMain, dialog, shell } = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');
const { spawn, execFile } = require('child_process');

// ---------- pandoc discovery ----------

/**
 * Try a list of candidate executable names. On Windows the binary is
 * `pandoc.exe`; on macOS / Linux it is just `pandoc`.
 */
function candidateNames() {
  if (process.platform === 'win32') return ['pandoc.exe', 'pandoc.cmd', 'pandoc.bat', 'pandoc'];
  return ['pandoc'];
}

function isExecutable(p) {
  try {
    const stat = fs.statSync(p);
    return stat.isFile();
  } catch {
    return false;
  }
}

/**
 * Probe `pandoc --version` on each candidate; first one that exits 0 wins.
 * 1) Bundled pandoc in bin/ next to the app (works in dev and packaged).
 * 2) System PATH pandoc.
 */
function findPandoc() {
  return new Promise((resolve) => {
    // Build a prioritised list: bundled first, then system candidates.
    const bundled = path.join(__dirname, 'bin', process.platform === 'win32' ? 'pandoc.exe' : 'pandoc');
    const extraRes = path.join(process.resourcesPath || '', 'bin', process.platform === 'win32' ? 'pandoc.exe' : 'pandoc');
    const candidates = [bundled, extraRes, ...candidateNames().map(n => n)];

    let i = 0;
    const tryNext = () => {
      if (i >= candidates.length) return resolve(null);
      const bin = candidates[i++];
      if (!isExecutable(bin)) return tryNext();
      execFile(bin, ['--version'], { windowsHide: true }, (err, stdout) => {
        if (!err && stdout) return resolve({ bin, version: stdout.split('\n')[0].trim() });
        tryNext();
      });
    };
    tryNext();
  });
}

// ---------- settings persistence ----------

function settingsPath() {
  return path.join(app.getPath('userData'), 'pandoc-gui-settings.json');
}

function loadSettings() {
  try {
    return JSON.parse(fs.readFileSync(settingsPath(), 'utf-8'));
  } catch {
    return { recent: [], lastInputDir: '', lastOutputDir: '', extraArgs: '' };
  }
}

function saveSettings(s) {
  try {
    fs.mkdirSync(path.dirname(settingsPath()), { recursive: true });
    fs.writeFileSync(settingsPath(), JSON.stringify(s, null, 2));
  } catch (e) {
    console.error('Failed to save settings:', e);
  }
}

function rememberRecent(filePath) {
  if (!filePath) return;
  const s = loadSettings();
  s.recent = [filePath, ...s.recent.filter((p) => p !== filePath)].slice(0, 10);
  saveSettings(s);
}

// ---------- format lists (cached at startup) ----------

let cachedFormats = null; // { inputs: [], outputs: [], extensions: [] }

function loadFormats(pandocBin) {
  return new Promise((resolve, reject) => {
    execFile(pandocBin, ['--list-input-formats'], { windowsHide: true }, (err, inOut) => {
      if (err) return reject(err);
      execFile(pandocBin, ['--list-output-formats'], { windowsHide: true }, (err2, outOut) => {
        if (err2) return reject(err2);
        resolve({
          inputs: inOut.trim().split(/\r?\n/).filter(Boolean),
          outputs: outOut.trim().split(/\r?\n/).filter(Boolean),
        });
      });
    });
  });
}

// ---------- file dialogs ----------

ipcMain.handle('dialog:openInput', async (_e, { defaultPath }) => {
  const win = BrowserWindow.getFocusedWindow();
  const res = await dialog.showOpenDialog(win, {
    title: 'Choose input file',
    defaultPath: defaultPath || os.homedir(),
    properties: ['openFile'],
  });
  if (res.canceled || !res.filePaths[0]) return null;
  return res.filePaths[0];
});

ipcMain.handle('dialog:openOutput', async (_e, { defaultPath, suggestedName }) => {
  const win = BrowserWindow.getFocusedWindow();
  const res = await dialog.showSaveDialog(win, {
    title: 'Save output as',
    defaultPath: path.join(defaultPath || os.homedir(), suggestedName || 'output'),
  });
  if (res.canceled || !res.filePath) return null;
  return res.filePath;
});

ipcMain.handle('shell:showItem', async (_e, p) => {
  if (p && fs.existsSync(p)) shell.showItemInFolder(p);
});

// ---------- run pandoc ----------

// Track the most recent child so the renderer can cancel it.
let activeChild = null;

ipcMain.handle('pandoc:run', async (event, { bin, args }) => {
  return new Promise((resolve) => {
    const send = (channel, payload) => {
      if (!event.sender.isDestroyed()) event.sender.send(channel, payload);
    };

    send('pandoc:log', {
      level: 'info',
      text: `$ ${bin} ${args.map((a) => (/\s/.test(a) ? JSON.stringify(a) : a)).join(' ')}\n`,
    });

    let child;
    try {
      child = spawn(bin, args, { windowsHide: true, env: process.env });
    } catch (err) {
      send('pandoc:log', { level: 'error', text: `Failed to start pandoc: ${err.message}\n` });
      return resolve({ code: -1, error: err.message });
    }

    activeChild = child;

    child.stdout.on('data', (buf) => send('pandoc:log', { level: 'stdout', text: buf.toString('utf-8') }));
    child.stderr.on('data', (buf) => send('pandoc:log', { level: 'stderr', text: buf.toString('utf-8') }));

    child.on('error', (err) => {
      send('pandoc:log', { level: 'error', text: `Failed to start pandoc: ${err.message}\n` });
      if (activeChild === child) activeChild = null;
      resolve({ code: -1, error: err.message });
    });

    child.on('close', (code, signal) => {
      if (activeChild === child) activeChild = null;
      send('pandoc:done', { code, signal });
      resolve({ code, signal });
    });
  });
});

ipcMain.handle('pandoc:cancel', () => {
  if (activeChild && !activeChild.killed) {
    try {
      // On Windows, pandoc doesn't always die from SIGTERM — use SIGKILL on win32.
      activeChild.kill(process.platform === 'win32' ? 'SIGKILL' : 'SIGTERM');
      return true;
    } catch (e) {
      return false;
    }
  }
  return false;
});

// ---------- settings IPC ----------

ipcMain.handle('settings:get', () => loadSettings());
ipcMain.handle('settings:set', (_e, s) => { saveSettings(s); return true; });
ipcMain.handle('settings:rememberRecent', (_e, p) => { rememberRecent(p); return true; });

// ---------- startup ----------

let mainWindow = null;

async function createWindow() {
  const pandoc = await findPandoc();
  if (pandoc) {
    try {
      cachedFormats = await loadFormats(pandoc.bin);
    } catch (e) {
      console.error('Failed to load pandoc format lists:', e);
    }
  }

  mainWindow = new BrowserWindow({
    width: 1100,
    height: 760,
    minWidth: 880,
    minHeight: 600,
    title: 'Pandoc GUI',
    backgroundColor: '#1e1e2e',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      nodeIntegration: false,
      contextIsolation: true,
    },
  });

  mainWindow.removeMenu();
  mainWindow.loadFile(path.join(__dirname, 'renderer', 'index.html'));

  // Send the discovered pandoc info to the renderer once the page is ready.
  mainWindow.webContents.on('did-finish-load', () => {
    mainWindow.webContents.send('pandoc:ready', {
      bin: pandoc ? pandoc.bin : null,
      version: pandoc ? pandoc.version : null,
      found: !!pandoc,
      formats: cachedFormats,
    });
  });
}

app.whenReady().then(createWindow);

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

app.on('activate', () => {
  if (BrowserWindow.getAllWindows().length === 0) createWindow();
});
