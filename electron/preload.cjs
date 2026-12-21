const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('prowessifyDesktop', {
  isDesktopApp: true,
  platform: process.platform,
  probeLocalInference: () => ipcRenderer.invoke('prowessify:probe-local-inference'),
});

