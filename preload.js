const { contextBridge, ipcRenderer } = require('electron');

// The only bridge between the page and the app: load/save the list, fit the window, sync theme color
contextBridge.exposeInMainWorld('todoStore', {
  platform: process.platform,
  load: () => ipcRenderer.invoke('store:load'),
  save: (data) => ipcRenderer.invoke('store:save', data),
  saveNow: (data) => ipcRenderer.sendSync('store:save-now', data),
  setFloat: (on) => ipcRenderer.send('window:float', on),
  fitHeight: (height) => ipcRenderer.send('window:fit', height),
  setTheme: (theme) => ipcRenderer.send('window:theme', theme),
  // Told whether you've picked the window's size yourself (then the card fills the window)
  onSized: (callback) => ipcRenderer.on('window:sized', (_e, sized) => callback(sized === true)),
  onRefit: (callback) => ipcRenderer.on('window:refit', () => callback()),
  onZoom: (callback) => ipcRenderer.on('window:zoom', (_e, zoom) => callback(zoom)),
  onTextScale: (callback) => ipcRenderer.on('window:text-scale', (_e, scale) => callback(scale)),
  windowControl: (action) => ipcRenderer.send('window:control', action),
  onMoved: (callback) => ipcRenderer.on('window:moved', (_e, d) => callback(d)),
  onWindowPosition: (callback) => ipcRenderer.on('window:position', (_e, p) => callback(p)),
  onMaximized: (callback) => ipcRenderer.on('window:maximized', (_e, on) => callback(on === true)),
  textSize: (direction) => ipcRenderer.send('window:text-size', direction),
});
