// The bridges between the game page and the desktop shell: checking for and installing updates, and
// "Continue with Google" through the player's own browser.
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('mabUpdate', {
  check: () => ipcRenderer.invoke('update:check'),
  download: (url) => ipcRenderer.invoke('update:download', url),
  install: () => ipcRenderer.invoke('update:install'),
  onProgress: (fn) => { ipcRenderer.removeAllListeners('update:progress'); ipcRenderer.on('update:progress', (_e, f) => fn(f)); },
});

contextBridge.exposeInMainWorld('mabAccount', {
  googleSignIn: (opts) => ipcRenderer.invoke('account:google', opts),
  cancelGoogle: () => ipcRenderer.invoke('account:google-cancel'),
});
