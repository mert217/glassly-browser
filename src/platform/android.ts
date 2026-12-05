import { registerPlugin } from '@capacitor/core';
import { App as CapApp } from '@capacitor/app';
import { NEWTAB, type Bookmark, type GlasslyApi, type Rect, type Site, type Suggestion, type Tab, type TabsState } from '../types';

interface TabEvent {
  key: string; url?: string; title?: string; loading?: boolean; finished?: boolean;
  canGoBack?: boolean; canGoForward?: boolean; blocked?: number; external?: string;
}
interface GlasslyWebView {
  open(o: { key: string; url: string }): Promise<void>;
  setBounds(o: { key: string; x: number; y: number; width: number; height: number; visible: boolean }): Promise<void>;
  close(o: { key: string }): Promise<void>;
  action(o: { key: string; name: string }): Promise<void>;
  pageContext(o: { key: string }): Promise<{ json: string }>;
  post(o: { key: string; json: string }): Promise<void>;
  setBlocker(o: { enabled: boolean }): Promise<void>;
  addListener(ev: 'tabEvent', cb: (e: TabEvent) => void): Promise<{ remove(): Promise<void> }>;
}
const Native = registerPlugin<GlasslyWebView>('GlasslyWebView');

type T = Tab & { lastActive: number; opened: boolean };
type Visit = { url: string; title: string; favicon: string | null; visits: number; ts: number };

const SEARCH_URL = 'https://yandex.com.tr/search/?text=';
const AI_URL = 'https://ai.glassly.biz';
const SLEEP_AFTER = 10 * 60 * 1000;
const ZERO: Rect = { x: 0, y: 0, width: 0, height: 0 };

export function installAndroidBridge() {
  const read = <V,>(k: string, f: V): V => { try { const v = localStorage.getItem(k); return v ? (JSON.parse(v) as V) : f; } catch { return f; } };
  const write = (k: string, v: unknown) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* dolu */ } };

  let bookmarks: Bookmark[] = read('gl.bookmarks', []);
  let visits: Record<string, Visit> = read('gl.history', {});
  let tabs: T[] = [];
  let activeId = 0;
  let seq = 1;
  let blocked = 0;
  let blockerOn = true;
  let layout: { web: Rect | null; ai: Rect | null; overlay: boolean } = { web: null, ai: null, overlay: false };
  let aiOpened = false;
  let aiLoaded = false;
  let pendingQ: string | null = null;
  const aiQueue: object[] = [];
  const listeners = new Map<string, Set<(d: never) => void>>();

  const emit = (ch: string, d?: unknown) => listeners.get(ch)?.forEach((cb) => (cb as (x: unknown) => void)(d));
  const snap = (): TabsState => ({
    activeId, blocked, blockerOn,
    tabs: tabs.map(({ lastActive: _l, opened: _o, ...t }) => t)
  });
  const push = () => emit('tabs:state', snap());
  const toast = (m: string) => emit('ui:toast', m);

  const isHttp = (u?: string) => /^https?:\/\//i.test(u || '');
  const isGlassly = (u: string) => { try { const h = new URL(u).hostname; return h === 'glassly.biz' || h.endsWith('.glassly.biz'); } catch { return false; } };
  const favicon = (u: string) => { try { return `https://icons.duckduckgo.com/ip3/${new URL(u).hostname}.ico`; } catch { return null; } };
  const key = (t: T) => `tab-${t.id}`;
  const find = (id: number) => tabs.find((t) => t.id === id);
  const active = () => find(activeId);

  /* Omnibox girdisi: @ai | URL | arama */
  function resolveInput(raw: string): { type: 'none' } | { type: 'ai'; prompt: string } | { type: 'url'; url: string } {
    const t = raw.trim();
    if (!t) return { type: 'none' };
    const ai = t.match(/^@ai\b\s*([\s\S]*)$/i);
    if (ai) return { type: 'ai', prompt: ai[1].trim() };
    if (/^https?:\/\//i.test(t) || t === NEWTAB) return { type: 'url', url: t };
    if (!/\s/.test(t)) {
      if (/^localhost(:\d+)?(\/|$)/i.test(t) || /^\d{1,3}(\.\d{1,3}){3}(:\d+)?(\/|$)/.test(t)) return { type: 'url', url: `http://${t}` };
      if (/^[^\s/]+\.[a-z]{2,}(:\d+)?(\/\S*)?$/i.test(t)) return { type: 'url', url: `https://${t}` };
    }
    return { type: 'url', url: SEARCH_URL + encodeURIComponent(t) };
  }

  /* Geçmiş */
  function addVisit(url: string, title: string, fav: string | null) {
    if (!isHttp(url)) return;
    const e = visits[url] || { url, title: '', favicon: null, visits: 0, ts: 0 };
    visits[url] = { ...e, title: title || e.title, favicon: fav || e.favicon, ts: Date.now(), visits: e.visits + 1 };
    const keys = Object.keys(visits);
    if (keys.length > 1500) keys.sort((a, b) => visits[a].ts - visits[b].ts).slice(0, 300).forEach((k) => delete visits[k]);
    write('gl.history', visits);
  }
  function suggestions(q: string): Suggestion[] {
    const n = q.toLowerCase();
    const hit = (x: { url: string; title?: string }) => x.url.toLowerCase().includes(n) || (x.title || '').toLowerCase().includes(n);
    const marks: Suggestion[] = bookmarks.filter(hit).map((b) => ({ ...b, kind: 'bookmark' as const }));
    const seen = new Set(marks.map((m) => m.url));
    const hist: Suggestion[] = Object.values(visits).filter((h) => hit(h) && !seen.has(h.url))
      .sort((a, b) => b.visits - a.visits || b.ts - a.ts)
      .map((h) => ({ url: h.url, title: h.title, favicon: h.favicon, kind: 'history' as const }));
    return [...marks, ...hist].slice(0, 6);
  }
  function topSites(): Site[] {
    const by: Record<string, Site> = {};
    for (const h of Object.values(visits)) {
      try {
        const u = new URL(h.url);
        const s = by[u.origin] || (by[u.origin] = { url: u.origin, title: u.hostname.replace(/^www\./, ''), favicon: null, visits: 0 });
        s.visits += h.visits;
        if (h.favicon) s.favicon = h.favicon;
      } catch { /* geçersiz */ }
    }
    return Object.values(by).sort((a, b) => b.visits - a.visits).slice(0, 8);
  }

  /* Native görünümlerin konumları */
  function applyLayout() {
    const web = layout.web ?? ZERO;
    for (const t of tabs) {
      if (!t.opened) continue;
      const visible = t.id === activeId && !!layout.web && !layout.overlay;
      Native.setBounds({ key: key(t), ...web, visible });
    }
    if (layout.ai && !aiOpened) openAi();
    if (aiOpened) Native.setBounds({ key: 'ai', ...(layout.ai ?? ZERO), visible: !!layout.ai && !layout.overlay });
  }

  /* Sekmeler */
  function openView(t: T, url: string) {
    t.opened = true; t.sleeping = false; t.url = url;
    Native.open({ key: key(t), url });
    applyLayout();
  }
  function activate(id: number) {
    const t = find(id);
    if (!t) return;
    const prev = active();
    if (prev) prev.lastActive = Date.now();
    activeId = id; t.lastActive = Date.now();
    if (!t.opened && t.url !== NEWTAB) openView(t, t.url);
    applyLayout(); push();
  }
  function create(url = NEWTAB, act = true) {
    const t: T = {
      id: seq++, url, title: url === NEWTAB ? 'Yeni Sekme' : url, favicon: null, loading: false,
      canGoBack: false, canGoForward: false, sleeping: false, audible: false, lastActive: Date.now(), opened: false
    };
    tabs.push(t);
    if (url !== NEWTAB) openView(t, url);
    if (act) activate(t.id); else push();
    return t.id;
  }
  function navigate(id: number, url: string) {
    const t = find(id);
    if (!t) return;
    if (url === NEWTAB) {
      if (t.opened) { Native.close({ key: key(t) }); t.opened = false; }
      Object.assign(t, { url: NEWTAB, title: 'Yeni Sekme', favicon: null, loading: false, canGoBack: false, canGoForward: false, sleeping: false });
    } else if (t.opened) {
      t.url = url; t.sleeping = false;
      Native.open({ key: key(t), url });
    } else openView(t, url);
    applyLayout(); push();
  }
  function close(id: number) {
    const i = tabs.findIndex((t) => t.id === id);
    if (i < 0) return;
    if (tabs[i].opened) Native.close({ key: key(tabs[i]) });
    tabs.splice(i, 1);
    if (!tabs.length) { create(); return; }
    if (id === activeId) activate(tabs[Math.min(i, tabs.length - 1)].id); else push();
  }
  function sleep(id: number) {
    const t = find(id);
    if (!t || id === activeId || !t.opened) return;
    Native.close({ key: key(t) });
    t.opened = false; t.sleeping = true; t.loading = false;
    push();
  }
  setInterval(() => {
    const now = Date.now();
    tabs.forEach((t) => { if (t.opened && t.id !== activeId && now - t.lastActive > SLEEP_AFTER) sleep(t.id); });
  }, 60_000);

  /* Glassly AI paneli */
  function openAi() {
    aiOpened = true;
    const q = pendingQ; pendingQ = null;
    Native.open({ key: 'ai', url: `${AI_URL}/?src=glassly-browser${q ? `&q=${encodeURIComponent(q)}` : ''}` });
  }
  function flushAi() {
    while (aiQueue.length) {
      const m = aiQueue.shift()!;
      Native.post({ key: 'ai', json: JSON.stringify({ source: 'glassly-browser', ...m }) });
    }
  }
  function queueAi(m: object) {
    emit('ui:command', 'open-ai');
    aiQueue.push(m);
    if (aiOpened && aiLoaded) flushAi();
  }
  function askAi(prompt: string) {
    if (!prompt) { emit('ui:command', 'open-ai'); return; }
    if (!aiOpened) { pendingQ = prompt; emit('ui:command', 'open-ai'); return; }
    queueAi({ type: 'ask', prompt });
  }
  async function summarize() {
    const t = active();
    if (!t || !t.opened || !isHttp(t.url)) return toast('Bu sayfanın içeriği okunamadı.');
    let page: { text?: string } | null = null;
    try { page = JSON.parse((await Native.pageContext({ key: key(t) })).json); } catch { page = null; }
    if (!page || !page.text) return toast('Bu sayfanın içeriği okunamadı.');
    queueAi({ type: 'summarize', prompt: 'Bu sayfayı özetle', page });
  }

  /* Native olaylar */
  Native.addListener('tabEvent', (e) => {
    if (e.external) { create(e.external); return; }
    if (typeof e.blocked === 'number') blocked = e.blocked;
    if (e.key === 'ai') {
      if (e.finished) { aiLoaded = true; setTimeout(flushAi, 500); }
      return;
    }
    const t = tabs.find((x) => key(x) === e.key);
    if (!t) return;
    if (e.url && e.url !== 'about:blank') { t.url = e.url; t.favicon = favicon(e.url); }
    if (e.title) t.title = e.title;
    t.loading = !!e.loading; t.canGoBack = !!e.canGoBack; t.canGoForward = !!e.canGoForward;
    if (e.finished) addVisit(t.url, t.title, t.favicon);
    push();
  });

  /* Donanım geri tuşu */
  CapApp.addListener('backButton', () => {
    if (layout.ai) { emit('ui:command', 'close-ai'); return; }
    const t = active();
    if (t?.canGoBack) { Native.action({ key: key(t), name: 'back' }); return; }
    if (t && t.url !== NEWTAB) { navigate(t.id, NEWTAB); return; }
    CapApp.minimizeApp();
  });

  const api: GlasslyApi = {
    platform: 'android',
    tabs: {
      state: async () => snap(),
      create: async (url) => { const r = url ? resolveInput(url) : null; return create(r && r.type === 'url' ? r.url : NEWTAB); },
      close: async (id) => close(id),
      activate: async (id) => activate(id),
      action: async (id, name) => { const t = find(id); if (t?.opened) await Native.action({ key: key(t), name }); },
      sleep: async (id) => sleep(id),
      reorder: async (ids) => {
        const ordered = ids.map((id) => find(id)).filter(Boolean) as T[];
        tabs = [...ordered, ...tabs.filter((t) => !ids.includes(t.id))];
        push();
      }
    },
    submit: async (id, text) => {
      const r = resolveInput(text);
      if (r.type === 'ai') askAi(r.prompt); else if (r.type === 'url') navigate(id, r.url);
    },
    layout: (l) => { layout = { web: l.web, ai: l.ai, overlay: l.overlay }; applyLayout(); },
    ai: {
      summarize,
      ask: async (p) => askAi(p),
      reload: async () => { aiLoaded = false; await Native.action({ key: 'ai', name: 'reload' }); }
    },
    bookmarks: {
      list: async () => bookmarks,
      toggle: async (b) => {
        if (!isHttp(b.url)) return bookmarks;
        const i = bookmarks.findIndex((x) => x.url === b.url);
        bookmarks = i >= 0 ? bookmarks.filter((x) => x.url !== b.url) : [{ url: b.url, title: b.title || b.url, favicon: b.favicon }, ...bookmarks];
        write('gl.bookmarks', bookmarks);
        return bookmarks;
      }
    },
    history: {
      search: async (q) => suggestions(q),
      top: async () => topSites(),
      clear: async () => { visits = {}; write('gl.history', visits); }
    },
    blocker: {
      toggle: async () => { blockerOn = !blockerOn; await Native.setBlocker({ enabled: blockerOn }); push(); return blockerOn; }
    },
    win: { minimize: async () => {}, maximize: async () => {}, close: async () => {} },
    on: ((channel: string, cb: (d: never) => void) => {
      if (!listeners.has(channel)) listeners.set(channel, new Set());
      listeners.get(channel)!.add(cb);
      return () => { listeners.get(channel)?.delete(cb); };
    }) as GlasslyApi['on']
  };

  (window as unknown as { glassly: GlasslyApi }).glassly = api;
  create(NEWTAB);
}
