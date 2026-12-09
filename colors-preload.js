const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('colors', {
  onState: (callback) => ipcRenderer.on('colors:state', (_e, s) => callback(s)),
  onHover: (callback) => ipcRenderer.on('colors:hover', (_e, hex) => callback(hex)),
  onPick: (callback) => ipcRenderer.on('colors:pick', (_e, hex) => callback(hex)),
  onEyedrop: (callback) => ipcRenderer.on('colors:eyedrop', (_e, on) => callback(on === true)),
  eyedrop: (on) => ipcRenderer.send('colors:eyedrop', on === true),
  setTheme: (theme) => ipcRenderer.send('colors:theme', theme),
  setRole: (key, hex, final) => ipcRenderer.send('colors:role', { key, hex, final: final === true }),
  size: (width, height) => ipcRenderer.send('colors:size', { width, height }),
  close: () => ipcRenderer.send('colors:close'),
});
