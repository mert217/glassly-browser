const { WebContentsView } = require('electron');

const NEWTAB = 'glassly://newtab';
const SLEEP_AFTER_MS = 10 * 60 * 1000; // 10 dk aktif olmayan sekme uyutulur
let seq = 1;

/**
 * Her sekme = izole bir WebContentsView (sandbox + contextIsolation).
 * Yeni sekme sayfası React tarafında çizilir; o sekmede native view yoktur.
 * Uyuyan sekmede webContents kapatılır (RAM serbest), URL/başlık/favicon saklanır.
 */
class TabManager {
  constructor({ win, partition, onChange, onVisit }) {
    this.win = win;
    this.partition = partition;
    this.onChange = onChange;
    this.onVisit = onVisit;
    this.tabs = [];
    this.activeId = 0;
    this.bounds = null;
    this.hidden = false;
    this._emitTimer = null;
    this._sleepTimer = setInterval(() => this.sleepIdle(), 60_000);
  }

  get active() { return this.tabs.find((t) => t.id === this.activeId); }
  find(id) { return this.tabs.find((t) => t.id === id); }
  activeWebContents() { const t = this.active; return t && t.view ? t.view.webContents : null; }

  snapshot() {
    return {
      activeId: this.activeId,
      tabs: this.tabs.map((t) => ({
        id: t.id, url: t.url, title: t.title, favicon: t.favicon, loading: t.loading,
        canGoBack: t.canGoBack, canGoForward: t.canGoForward, sleeping: t.sleeping, audible: t.audible
      }))
    };
  }

  emit() {
    clearTimeout(this._emitTimer);
    this._emitTimer = setTimeout(() => this.onChange(this.snapshot()), 16);
  }

  create(url = NEWTAB, activate = true) {
    const tab = {
      id: seq++, url, title: url === NEWTAB ? 'Yeni Sekme' : url, favicon: null, loading: false,
      canGoBack: false, canGoForward: false, sleeping: false, audible: false, view: null, lastActive: Date.now()
    };
    this.tabs.push(tab);
    if (url !== NEWTAB) this.ensureView(tab).webContents.loadURL(url).catch(() => {});
    if (activate) this.activate(tab.id); else this.emit();
    return tab.id;
  }

  ensureView(tab) {
    if (tab.view) return tab.view;
    const view = new WebContentsView({
      webPreferences: { partition: this.partition, sandbox: true, contextIsolation: true, nodeIntegration: false, spellcheck: true }
    });
    try { view.setBorderRadius(12); } catch {}
    view.setVisible(false);
    this.win.contentView.addChildView(view);
    tab.view = view;

    const wc = view.webContents;
    const sync = () => {
      tab.url = wc.getURL() || tab.url;
      tab.title = wc.getTitle() || tab.title;
      tab.canGoBack = wc.navigationHistory.canGoBack();
      tab.canGoForward = wc.navigationHistory.canGoForward();
      this.emit();
    };
    wc.on('page-title-updated', (_e, title) => { tab.title = title; this.emit(); });
    wc.on('page-favicon-updated', (_e, icons) => { tab.favicon = icons[0] || null; this.emit(); });
    wc.on('did-start-loading', () => { tab.loading = true; this.emit(); });
    wc.on('did-stop-loading', () => {
      tab.loading = false; sync();
      this.onVisit({ url: tab.url, title: tab.title, favicon: tab.favicon });
    });
    wc.on('did-navigate', sync);
    wc.on('did-navigate-in-page', sync);
    wc.on('media-started-playing', () => { tab.audible = true; this.emit(); });
    wc.on('media-paused', () => { tab.audible = false; this.emit(); });
    wc.on('render-process-gone', () => { tab.loading = false; this.emit(); });
    wc.setWindowOpenHandler(({ url }) => {
      if (/^https?:/i.test(url)) this.create(url);
      return { action: 'deny' };
    });
    this.layout();
    return view;
  }

  destroyView(tab) {
    if (!tab.view) return;
    try { this.win.contentView.removeChildView(tab.view); } catch {}
    try { tab.view.webContents.close(); } catch {}
    tab.view = null;
  }

  activate(id) {
    const tab = this.find(id);
    if (!tab) return;
    const prev = this.active;
    if (prev) prev.lastActive = Date.now();
    this.activeId = id;
    tab.lastActive = Date.now();
    if (!tab.view && tab.url !== NEWTAB) {
      tab.sleeping = false;
      this.ensureView(tab).webContents.loadURL(tab.url).catch(() => {});
    }
    this.layout();
    this.emit();
    if (tab.view) tab.view.webContents.focus();
  }

  navigate(id, url) {
    const tab = this.find(id);
    if (!tab) return;
    if (url === NEWTAB) {
      this.destroyView(tab);
      Object.assign(tab, { url: NEWTAB, title: 'Yeni Sekme', favicon: null, loading: false, canGoBack: false, canGoForward: false, sleeping: false });
    } else {
      tab.sleeping = false;
      tab.url = url;
      this.ensureView(tab).webContents.loadURL(url).catch(() => {});
    }
    this.layout();
    this.emit();
    if (tab.view) tab.view.webContents.focus();
  }

  action(id, name) {
    const wc = this.find(id)?.view?.webContents;
    if (!wc) return;
    if (name === 'back') wc.navigationHistory.goBack();
    else if (name === 'forward') wc.navigationHistory.goForward();
    else if (name === 'reload') wc.reload();
    else if (name === 'stop') wc.stop();
  }

  close(id) {
    const idx = this.tabs.findIndex((t) => t.id === id);
    if (idx < 0) return;
    this.destroyView(this.tabs[idx]);
    this.tabs.splice(idx, 1);
    if (!this.tabs.length) return void this.create();
    if (id === this.activeId) this.activate(this.tabs[Math.min(idx, this.tabs.length - 1)].id);
    else this.emit();
  }

  closeActive() { if (this.activeId) this.close(this.activeId); }

  cycle(step) {
    if (this.tabs.length < 2) return;
    const i = this.tabs.findIndex((t) => t.id === this.activeId);
    this.activate(this.tabs[(i + step + this.tabs.length) % this.tabs.length].id);
  }

  reorder(ids) {
    const ordered = ids.map((id) => this.find(id)).filter(Boolean);
    const rest = this.tabs.filter((t) => !ids.includes(t.id));
    this.tabs = [...ordered, ...rest];
    this.emit();
  }

  sleep(id) {
    const tab = this.find(id);
    if (!tab || id === this.activeId || !tab.view) return;
    this.destroyView(tab);
    tab.sleeping = true;
    tab.loading = false;
    tab.audible = false;
    this.emit();
  }

  sleepIdle() {
    const now = Date.now();
    for (const t of this.tabs) {
      if (t.view && t.id !== this.activeId && now - t.lastActive > SLEEP_AFTER_MS && !t.view.webContents.isCurrentlyAudible()) {
        this.sleep(t.id);
      }
    }
  }

  setLayout(bounds, hidden) {
    this.bounds = bounds;
    this.hidden = hidden;
    this.layout();
  }

  layout() {
    for (const t of this.tabs) {
      if (!t.view) continue;
      const show = t.id === this.activeId && !!this.bounds && !this.hidden;
      t.view.setVisible(show);
      if (this.bounds) t.view.setBounds(this.bounds);
    }
  }

  destroy() { clearInterval(this._sleepTimer); }
}

module.exports = { TabManager, NEWTAB };
