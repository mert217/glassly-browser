// ai.glassly.biz paneline yüklenen preload.
// Tarayıcı -> web sitesi: window.postMessage({ source:'glassly-browser', type, ... })
// Web sitesi -> tarayıcı: window.glasslyBrowser.requestPageContext()
const { contextBridge, ipcRenderer } = require('electron');

ipcRenderer.on('glassly:message', (_e, msg) => {
  window.postMessage({ source: 'glassly-browser', ...msg }, '*');
});

contextBridge.exposeInMainWorld('glasslyBrowser', {
  isGlasslyBrowser: true,
  version: '0.1.0',
  requestPageContext: () => ipcRenderer.invoke('ai:page-context')
});
