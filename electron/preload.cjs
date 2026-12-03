const { contextBridge, ipcRenderer } = require('electron')

contextBridge.exposeInMainWorld('mpNative', {
  isElectron: true,
  version: () => ipcRenderer.invoke('mp-version'),
  saveBackup: (name, json) => ipcRenderer.invoke('mp-save-backup', name, json),
  backupDir: () => ipcRenderer.invoke('mp-backup-dir'),
  pickBackupDir: () => ipcRenderer.invoke('mp-pick-dir'),
  lanInfo: () => ipcRenderer.invoke('mp-lan'),
  syncStart: () => ipcRenderer.invoke('mp-sync-start'),
  onSyncRequest: cb => { ipcRenderer.removeAllListeners('mp-sync-req'); ipcRenderer.on('mp-sync-req', (_e, id, path, body) => cb(id, path, body)) },
  syncReply: (id, status, body) => ipcRenderer.send('mp-sync-res', id, status, body),
  printHtml: (html, silent) => ipcRenderer.invoke('mp-print', html, silent),
  updateState: () => ipcRenderer.invoke('mp-update-state'),
  onUpdate: cb => ipcRenderer.on('mp-update', (_e, s) => cb(s)),
  installUpdate: () => ipcRenderer.send('mp-install-update'),
  openExternal: url => ipcRenderer.send('mp-open', url),
})
