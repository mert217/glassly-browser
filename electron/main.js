const path = require('path');
const { app, BrowserWindow, WebContentsView, ipcMain, session, Menu } = require('electron');
const { TabManager, NEWTAB } = require('./tabs');
const { Store } = require('./store');
const blocker = require('./blocker');

const DEV = !app.isPackaged && process.argv.includes('--dev');
const DEV_URL = 'http://localhost:5173';
const AI_URL = 'https://ai.glassly.biz';
const SEARCH_URL = 'https://yandex.com.tr/search/?text=';
const PARTITION = 'persist:glassly';
const isMac = process.platform === 'darwin';

let win = null;
let tabs = null;
let aiView = null;
let aiLoaded = false;
let aiPending = [];
let pendingQuery = null;
let layout = { web: null, ai: null, overlay: false };
let bookmarks, history;

if (!app.requestSingleInstanceLock()) app.quit();

/* ---------------- Yardımcılar ---------------- */
const send = (channel, data) => { if (win && !win.isDestroyed()) win.webContents.send(channel, data); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const isGlassly = (u) => { try { const h = new URL(u).hostname; return h === 'glassly.biz' || h.endsWith('.glassly.biz'); } catch { return false; } };
const isHttp = (u) => /^https?:\/\//i.test(u || '');

/** Omnibox girdisini çözer: @ai | URL | arama */
function resolveInput(raw) {
  const t = (raw || '').trim();
  if (!t) return { type: 'none' };
  const ai = t.match(/^@ai\b\s*(.*)$/is);
  if (ai) return { type: 'ai', prompt: ai[1].trim() };
  if (/^https?:\/\//i.test(t) || t === 'about:blank') return { type: 'url', url: t };
  if (t === NEWTAB) return { type: 'url', url: NEWTAB };
  if (!/\s/.test(t)) {
    if (/^localhost(:\d+)?(\/|$)/i.test(t) || /^\d{1,3}(\.\d{1,3}){3}(:\d+)?(\/|$)/.test(t)) return { type: 'url', url: `http://${t}` };
    if (/^[^\s/]+\.[a-z]{2,}(:\d+)?(\/\S*)?$/i.test(t)) return { type: 'url', url: `https://${t}` };
  }
  return { type: 'url', url: SEARCH_URL + encodeURIComponent(t) };
}

/* ---------------- Geçmiş ve yer imleri ---------------- */
function addHistory({ url, title, favicon }) {
  if (!isHttp(url)) return;
  const map = history.data;
  const e = map[url] || { url, title: '', favicon: null, visits: 0, ts: 0 };
  Object.assign(e, { title: title || e.title, favicon: favicon || e.favicon, ts: Date.now() });
  e.visits += 1;
  map[url] = e;
  const keys = Object.keys(map);
  if (keys.length > 3000) {
    keys.sort((a, b) => map[a].ts - map[b].ts).slice(0, 500).forEach((k) => delete map[k]);
  }
  history.save();
}

function searchSuggestions(q) {
  const needle = q.toLowerCase();
  const hit = (x) => x.url.toLowerCase().includes(needle) || (x.title || '').toLowerCase().includes(needle);
  const marks = bookmarks.data.filter(hit).map((b) => ({ ...b, kind: 'bookmark' }));
  const seen = new Set(marks.map((m) => m.url));
  const hist = Object.values(history.data)
    .filter((h) => hit(h) && !seen.has(h.url))
    .sort((a, b) => b.visits * 1e9 + b.ts - (a.visits * 1e9 + a.ts))
    .map((h) => ({ url: h.url, title: h.title, favicon: h.favicon, kind: 'history' }));
  return [...marks, ...hist].slice(0, 6);
}

function topSites() {
  const byOrigin = {};
  for (const h of Object.values(history.data)) {
    try {
      const origin = new URL(h.url).origin;
      const s = byOrigin[origin] || (byOrigin[origin] = { url: origin, title: new URL(h.url).hostname.replace(/^www\./, ''), favicon: null, visits: 0 });
      s.visits += h.visits;
      if (h.favicon) s.favicon = h.favicon;
    } catch {}
  }
  return Object.values(byOrigin).sort((a, b) => b.visits - a.visits).slice(0, 8);
}

/* ---------------- Glassly AI paneli ---------------- */
function createAi() {
  const q = pendingQuery;
  pendingQuery = null;
  aiView = new WebContentsView({
    webPreferences: {
      partition: 'persist:glassly-ai', preload: path.join(__dirname, 'ai-preload.js'),
      sandbox: true, contextIsolation: true, nodeIntegration: false
    }
  });
  try { aiView.setBorderRadius(14); } catch {}
  win.contentView.addChildView(aiView);
  const wc = aiView.webContents;
  // Panel yalnızca glassly.biz alan adlarında kalır; diğer bağlantılar yeni sekmede açılır.
  wc.on('will-navigate', (e, url) => { if (!isGlassly(url)) { e.preventDefault(); if (isHttp(url)) tabs.create(url); } });
  wc.setWindowOpenHandler(({ url }) => { if (isHttp(url)) tabs.create(url); return { action: 'deny' }; });
  wc.on('did-finish-load', async () => {
    aiLoaded = true;
    await sleep(500);
    aiPending.splice(0).forEach((m) => wc.send('glassly:message', m));
  });
  wc.loadURL(`${AI_URL}/?src=glassly-browser${q ? `&q=${encodeURIComponent(q)}` : ''}`);
}

function queueAiMessage(msg) {
  send('ui:command', 'open-ai');
  if (aiView && aiLoaded) aiView.webContents.send('glassly:message', msg);
  else aiPending.push(msg);
}

function askAi(prompt) {
  if (!prompt) return send('ui:command', 'open-ai');
  if (!aiView) { pendingQuery = prompt; send('ui:command', 'open-ai'); return; }
  queueAiMessage({ type: 'ask', prompt });
}

const CONTEXT_SCRIPT = `(() => {
  const root = document.querySelector('article, main') || document.body;
  const text = (root.innerText || '').replace(/\\n{3,}/g, '\\n\\n').trim().slice(0, 24000);
  return { url: location.href, title: document.title, lang: document.documentElement.lang || '',
           selection: String(window.getSelection() || '').slice(0, 4000), text };
})()`;

async function getPageContext() {
  const wc = tabs.activeWebContents();
  if (!wc || !isHttp(wc.getURL())) return null;
  try { return await wc.executeJavaScript(CONTEXT_SCRIPT, true); } catch { return null; }
}

async function summarizePage() {
  const page = await getPageContext();
  if (!page || !page.text) return send('ui:toast', 'Bu sayfanın içeriği okunamadı.');
  queueAiMessage({ type: 'summarize', prompt: 'Bu sayfayı özetle', page });
}

function applyLayout() {
  tabs.setLayout(layout.web, layout.overlay);
  if (layout.ai && !aiView) createAi();
  if (aiView) {
    aiView.setVisible(!!layout.ai && !layout.overlay);
    if (layout.ai) aiView.setBounds(layout.ai);
  }
}

/* ---------------- Pencere ---------------- */
function createWindow() {
  win = new BrowserWindow({
    width: 1360, height: 860, minWidth: 900, minHeight: 600, show: false, frame: false,
    backgroundColor: isMac ? '#00000000' : '#0b0b14',
    ...(isMac ? { vibrancy: 'under-window', visualEffectState: 'active' } : {}),
    webPreferences: { preload: path.join(__dirname, 'preload.js'), sandbox: true, contextIsolation: true, nodeIntegration: false }
  });
  win.once('ready-to-show', () => win.show());
  win.on('maximize', () => send('win:maximized', true));
  win.on('unmaximize', () => send('win:maximized', false));
  win.on('closed', () => { win = null; aiView = null; aiLoaded = false; });

  tabs = new TabManager({
    win, partition: PARTITION, onVisit: addHistory,
    onChange: (snap) => send('tabs:state', { ...snap, blocked: blocker.state.count, blockerOn: blocker.state.enabled })
  });
  blocker.state.onBlock = () => tabs.emit();
  tabs.create(NEWTAB);

  if (DEV) win.loadURL(DEV_URL); else win.loadFile(path.join(__dirname, '../dist/index.html'));
}

function setupSession() {
  const ses = session.fromPartition(PARTITION);
  ses.setUserAgent(ses.getUserAgent().replace(/\sElectron\/\S+/, '').replace(/\sglassly-browser\/\S+/, ''));
  blocker.install(ses);
  const allowed = new Set(['fullscreen', 'clipboard-sanitized-write', 'pointerLock']);
  ses.setPermissionRequestHandler((_wc, permission, cb) => cb(allowed.has(permission)));
}

/* ---------------- IPC ---------------- */
function setupIpc() {
  // Yalnızca arayüz penceresinden gelen çağrılar kabul edilir.
  const handle = (channel, fn) => ipcMain.handle(channel, (e, ...args) => {
    if (!win || e.sender !== win.webContents) throw new Error('Yetkisiz IPC çağrısı');
    return fn(...args);
  });

  handle('tabs:state', () => ({ ...tabs.snapshot(), blocked: blocker.state.count, blockerOn: blocker.state.enabled }));
  handle('tabs:create', (url) => tabs.create(url && resolveInput(url).url ? resolveInput(url).url : NEWTAB));
  handle('tabs:close', (id) => tabs.close(id));
  handle('tabs:activate', (id) => tabs.activate(id));
  handle('tabs:action', (id, name) => tabs.action(id, name));
  handle('tabs:sleep', (id) => tabs.sleep(id));
  handle('tabs:reorder', (ids) => tabs.reorder(ids));

  handle('nav:submit', (id, text) => {
    const r = resolveInput(text);
    if (r.type === 'ai') askAi(r.prompt);
    else if (r.type === 'url') tabs.navigate(id, r.url);
  });

  ipcMain.on('layout:set', (e, l) => {
    if (!win || e.sender !== win.webContents || !l) return;
    layout = { web: l.web || null, ai: l.ai || null, overlay: !!l.overlay };
    applyLayout();
  });

  handle('ai:summarize', summarizePage);
  handle('ai:ask', askAi);
  handle('ai:reload', () => { if (aiView) { aiLoaded = false; aiView.webContents.reload(); } });
  // ai.glassly.biz sayfası bağlam isteyebilir (yalnızca AI görünümünden).
  ipcMain.handle('ai:page-context', (e) => {
    if (!aiView || e.sender !== aiView.webContents || !isGlassly(e.sender.getURL())) throw new Error('Yetkisiz');
    return getPageContext();
  });

  handle('bookmarks:list', () => bookmarks.data);
  handle('bookmarks:toggle', (b) => {
    if (!b || !isHttp(b.url)) return bookmarks.data;
    const i = bookmarks.data.findIndex((x) => x.url === b.url);
    if (i >= 0) bookmarks.data.splice(i, 1);
    else bookmarks.data.unshift({ url: b.url, title: b.title || b.url, favicon: b.favicon || null });
    bookmarks.save();
    return bookmarks.data;
  });
  handle('history:search', (q) => searchSuggestions(String(q || '')));
  handle('history:top', topSites);
  handle('history:clear', () => { history.data = {}; history.save(); });

  handle('blocker:toggle', () => { blocker.state.enabled = !blocker.state.enabled; tabs.emit(); return blocker.state.enabled; });

  handle('win:minimize', () => win.minimize());
  handle('win:maximize', () => (win.isMaximized() ? win.unmaximize() : win.maximize()));
  handle('win:close', () => win.close());
}

function setupMenu() {
  const cmd = (c) => () => send('ui:command', c);
  const template = [
    ...(isMac ? [{ role: 'appMenu' }] : []),
    {
      label: 'Sekme',
      submenu: [
        { label: 'Yeni sekme', accelerator: 'CmdOrCtrl+T', click: () => { tabs.create(NEWTAB); cmd('focus-omnibox')(); } },
        { label: 'Sekmeyi kapat', accelerator: 'CmdOrCtrl+W', click: () => tabs.closeActive() },
        { label: 'Sonraki sekme', accelerator: 'Ctrl+Tab', click: () => tabs.cycle(1) },
        { label: 'Önceki sekme', accelerator: 'Ctrl+Shift+Tab', click: () => tabs.cycle(-1) },
        { type: 'separator' },
        { label: 'Adres çubuğuna odaklan', accelerator: 'CmdOrCtrl+L', click: cmd('focus-omnibox') },
        { label: 'Yer imi ekle / kaldır', accelerator: 'CmdOrCtrl+D', click: cmd('toggle-bookmark') }
      ]
    },
    {
      label: 'Görünüm',
      submenu: [
        { label: 'Glassly AI panelini aç / kapat', accelerator: 'CmdOrCtrl+J', click: cmd('toggle-ai') },
        { label: 'Sayfayı özetle', accelerator: 'CmdOrCtrl+Shift+J', click: summarizePage },
        { label: 'Dikey / yatay sekme düzeni', accelerator: 'CmdOrCtrl+Shift+L', click: cmd('toggle-layout') },
        { type: 'separator' },
        { label: 'Yenile', accelerator: 'CmdOrCtrl+R', click: () => tabs.action(tabs.activeId, 'reload') },
        { label: 'Geri', accelerator: 'CmdOrCtrl+[', click: () => tabs.action(tabs.activeId, 'back') },
        { label: 'İleri', accelerator: 'CmdOrCtrl+]', click: () => tabs.action(tabs.activeId, 'forward') },
        { label: 'Geliştirici araçları', accelerator: 'F12', click: () => tabs.activeWebContents()?.toggleDevTools() },
        { role: 'togglefullscreen' }
      ]
    },
    { label: 'Düzen', submenu: [{ role: 'undo' }, { role: 'redo' }, { type: 'separator' }, { role: 'cut' }, { role: 'copy' }, { role: 'paste' }, { role: 'selectAll' }] }
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

app.whenReady().then(() => {
  bookmarks = new Store('bookmarks', []);
  history = new Store('history', {});
  setupSession();
  setupIpc();
  createWindow();
  setupMenu();
  app.on('activate', () => { if (!BrowserWindow.getAllWindows().length) createWindow(); });
});

app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });
app.on('before-quit', () => { bookmarks?.flush(); history?.flush(); tabs?.destroy(); });
app.on('window-all-closed', () => { if (!isMac) app.quit(); });
