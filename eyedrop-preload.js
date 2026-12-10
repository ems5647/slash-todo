const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('eyedrop', {
  onStart: (callback) => ipcRenderer.on('eyedrop:start', (_e, sourceId) => callback(sourceId)),
  onStop: (callback) => ipcRenderer.on('eyedrop:stop', () => callback()),
  onRects: (callback) => ipcRenderer.on('eyedrop:rects', (_e, rects) => callback(rects)),
  ready: (ok) => ipcRenderer.send('eyedrop:ready', ok === true),
  ignore: (on) => ipcRenderer.send('eyedrop:ignore', on === true),
  hover: (hex) => ipcRenderer.send('eyedrop:hover', hex),
  pick: (hex) => ipcRenderer.send('eyedrop:pick', hex),
  cancel: () => ipcRenderer.send('eyedrop:cancel'),
});
