const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('eyedrop', {
  onShot: (callback) => ipcRenderer.on('eyedrop:shot', (_e, shot) => callback(shot)),
  onRects: (callback) => ipcRenderer.on('eyedrop:rects', (_e, rects) => callback(rects)),
  ignore: (on) => ipcRenderer.send('eyedrop:ignore', on === true),
  hover: (hex) => ipcRenderer.send('eyedrop:hover', hex),
  pick: (hex) => ipcRenderer.send('eyedrop:pick', hex),
  cancel: () => ipcRenderer.send('eyedrop:cancel'),
});
