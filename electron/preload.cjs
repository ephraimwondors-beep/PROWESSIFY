const { contextBridge } = require('electron');

contextBridge.exposeInMainWorld('prowessifyDesktop', {
  isDesktopApp: true,
  platform: process.platform,
});
