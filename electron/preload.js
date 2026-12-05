// Arayüz (React) penceresi için köprü. Sadece beyaz listedeki kanallar açık.
const { contextBridge, ipcRenderer } = require('electron');

const inv = (channel, ...args) => ipcRenderer.invoke(channel, ...args);
const EVENTS = new Set(['tabs:state', 'ui:command', 'ui:toast', 'win:maximized']);

contextBridge.exposeInMainWorld('glassly', {
  platform: process.platform,
  tabs: {
    state: () => inv('tabs:state'),
    create: (url) => inv('tabs:create', url),
    close: (id) => inv('tabs:close', id),
    activate: (id) => inv('tabs:activate', id),
    action: (id, name) => inv('tabs:action', id, name),
    sleep: (id) => inv('tabs:sleep', id),
    reorder: (ids) => inv('tabs:reorder', ids)
  },
  submit: (id, text) => inv('nav:submit', id, text),
  layout: (l) => ipcRenderer.send('layout:set', l),
  ai: {
    summarize: () => inv('ai:summarize'),
    ask: (prompt) => inv('ai:ask', prompt),
    reload: () => inv('ai:reload')
  },
  bookmarks: {
    list: () => inv('bookmarks:list'),
    toggle: (b) => inv('bookmarks:toggle', b)
  },
  history: {
    search: (q) => inv('history:search', q),
    top: () => inv('history:top'),
    clear: () => inv('history:clear')
  },
  blocker: { toggle: () => inv('blocker:toggle') },
  win: {
    minimize: () => inv('win:minimize'),
    maximize: () => inv('win:maximize'),
    close: () => inv('win:close')
  },
  on: (channel, cb) => {
    if (!EVENTS.has(channel)) return () => {};
    const handler = (_e, data) => cb(data);
    ipcRenderer.on(channel, handler);
    return () => ipcRenderer.removeListener(channel, handler);
  }
});
