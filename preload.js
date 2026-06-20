// Bridge between the renderer (sandboxed) and the main process.
// Exposes a small, intentional API — the renderer cannot touch Node directly.

const { contextBridge, ipcRenderer, webUtils } = require('electron');

contextBridge.exposeInMainWorld('api', {
  // One-shot calls.
  openInput: (defaultPath) => ipcRenderer.invoke('dialog:openInput', { defaultPath }),
  openOutput: (defaultPath, suggestedName) =>
    ipcRenderer.invoke('dialog:openOutput', { defaultPath, suggestedName }),
  showInFolder: (p) => ipcRenderer.invoke('shell:showItem', p),

  runPandoc: (bin, args) => ipcRenderer.invoke('pandoc:run', { bin, args }),
  cancelPandoc: () => ipcRenderer.invoke('pandoc:cancel'),

  settings: {
    get: () => ipcRenderer.invoke('settings:get'),
    set: (s) => ipcRenderer.invoke('settings:set', s),
    rememberRecent: (p) => ipcRenderer.invoke('settings:rememberRecent', p),
  },

  // Resolve a dropped File to its absolute path.
  // webUtils.getPathForFile() is the supported way since Electron 32.
  getPathForFile: (file) => {
    try { return webUtils.getPathForFile(file); }
    catch { return ''; }
  },

  // Streaming subscriptions — return an unsubscribe function.
  onLog: (cb) => {
    const handler = (_e, payload) => cb(payload);
    ipcRenderer.on('pandoc:log', handler);
    return () => ipcRenderer.removeListener('pandoc:log', handler);
  },
  onDone: (cb) => {
    const handler = (_e, payload) => cb(payload);
    ipcRenderer.on('pandoc:done', handler);
    return () => ipcRenderer.removeListener('pandoc:done', handler);
  },
  onReady: (cb) => {
    const handler = (_e, payload) => cb(payload);
    ipcRenderer.on('pandoc:ready', handler);
    return () => ipcRenderer.removeListener('pandoc:ready', handler);
  },
});
