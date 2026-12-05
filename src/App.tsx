import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  ArrowLeft, ArrowRight, PanelLeft, PanelTop, Plus, RotateCw, ShieldCheck, ShieldOff, Sparkles, Star, X
} from 'lucide-react';
import { NEWTAB, type Bookmark, type Rect, type TabsState } from './types';
import IconButton from './components/IconButton';
import WindowControls from './components/WindowControls';
import TabList from './components/TabList';
import Omnibox from './components/Omnibox';
import AiPanel from './components/AiPanel';
import NewTab from './components/NewTab';

type Mode = 'vertical' | 'horizontal';
const g = window.glassly;
const mobile = g.platform === 'android';
const load = <T,>(key: string, fallback: T): T => {
  try { const v = localStorage.getItem(key); return v ? (JSON.parse(v) as T) : fallback; } catch { return fallback; }
};
const toRect = (el: HTMLElement | null): Rect | null => {
  if (!el) return null;
  const b = el.getBoundingClientRect();
  return { x: Math.round(b.x), y: Math.round(b.y), width: Math.max(0, Math.round(b.width)), height: Math.max(0, Math.round(b.height)) };
};

export default function App() {
  const [state, setState] = useState<TabsState>({ tabs: [], activeId: 0, blocked: 0, blockerOn: true });
  const [mode, setMode] = useState<Mode>(() => (mobile ? 'horizontal' : load<Mode>('gl.mode', 'vertical')));
  const [aiOpen, setAiOpen] = useState(() => load('gl.aiOpen', false));
  const [aiWidth, setAiWidth] = useState(() => load('gl.aiWidth', 400));
  const [omniOpen, setOmniOpen] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [focusSignal, setFocusSignal] = useState(0);
  const [bookmarks, setBookmarks] = useState<Bookmark[]>([]);
  const [toast, setToast] = useState<string | null>(null);

  const webRef = useRef<HTMLDivElement>(null);
  const aiRef = useRef<HTMLDivElement>(null);

  const tab = state.tabs.find((t) => t.id === state.activeId);
  const isNew = tab?.url === NEWTAB;
  const bookmarked = !!tab && bookmarks.some((b) => b.url === tab.url);

  const toggleBookmark = useCallback(async () => {
    if (!tab || tab.url === NEWTAB) return;
    setBookmarks(await g.bookmarks.toggle({ url: tab.url, title: tab.title, favicon: tab.favicon }));
  }, [tab]);

  /* Durum + olaylar */
  const cmdRef = useRef<(c: string) => void>(() => {});
  cmdRef.current = (c) => {
    if (c === 'focus-omnibox') setFocusSignal((n) => n + 1);
    else if (c === 'toggle-ai') setAiOpen((o) => !o);
    else if (c === 'open-ai') setAiOpen(true);
    else if (c === 'close-ai') setAiOpen(false);
    else if (c === 'toggle-layout') setMode((m) => (m === 'vertical' ? 'horizontal' : 'vertical'));
    else if (c === 'toggle-bookmark') toggleBookmark();
  };
  useEffect(() => {
    g.tabs.state().then(setState);
    g.bookmarks.list().then(setBookmarks);
    const offs = [
      g.on('tabs:state', setState),
      g.on('ui:command', (c) => cmdRef.current(c)),
      g.on('ui:toast', (m) => { setToast(m); setTimeout(() => setToast(null), 2800); })
    ];
    return () => offs.forEach((off) => off());
  }, []);

  useEffect(() => { localStorage.setItem('gl.mode', JSON.stringify(mode)); }, [mode]);
  useEffect(() => { localStorage.setItem('gl.aiOpen', JSON.stringify(aiOpen)); }, [aiOpen]);
  useEffect(() => { localStorage.setItem('gl.aiWidth', JSON.stringify(aiWidth)); }, [aiWidth]);

  /* Native görünümlerin (web sekmesi + AI paneli) konumunu ana sürece bildir */
  const overlay = omniOpen || dragging;
  const push = useCallback(() => {
    g.layout({ web: toRect(webRef.current), ai: aiOpen ? toRect(aiRef.current) : null, overlay });
  }, [aiOpen, overlay]);
  useLayoutEffect(() => {
    push();
    const ro = new ResizeObserver(push);
    if (webRef.current) ro.observe(webRef.current);
    if (aiRef.current) ro.observe(aiRef.current);
    window.addEventListener('resize', push);
    return () => { ro.disconnect(); window.removeEventListener('resize', push); };
  }, [push, mode, aiWidth, aiOpen]);

  const reorder = (ids: number[]) => {
    setState((s) => ({ ...s, tabs: ids.map((id) => s.tabs.find((t) => t.id === id)!).filter(Boolean) }));
    g.tabs.reorder(ids);
  };

  const nav = (
    <div className="flex items-center gap-0.5">
      <IconButton icon={ArrowLeft} label="Geri" disabled={!tab?.canGoBack} onClick={() => tab && g.tabs.action(tab.id, 'back')} />
      <IconButton icon={ArrowRight} label="İleri" disabled={!tab?.canGoForward} onClick={() => tab && g.tabs.action(tab.id, 'forward')} />
      <IconButton icon={tab?.loading ? X : RotateCw} label={tab?.loading ? 'Durdur' : 'Yenile'} disabled={isNew}
        onClick={() => tab && g.tabs.action(tab.id, tab.loading ? 'stop' : 'reload')} />
    </div>
  );

  const actions = (
    <div className="flex items-center gap-0.5">
      <IconButton icon={Star} label="Yer imi (Ctrl/Cmd+D)" active={bookmarked} disabled={isNew} onClick={toggleBookmark} />
      <button
        type="button" onClick={() => g.blocker.toggle()} aria-label="Reklam ve izleyici engelleyici"
        title={state.blockerOn ? `Engelleyici açık · ${state.blocked} istek engellendi` : 'Engelleyici kapalı'}
        className={`no-drag flex h-8 items-center gap-1 rounded-lg px-2 transition-colors hover:bg-white/10 ${state.blockerOn ? 'text-emerald-300' : 'text-white/40'}`}
      >
        {state.blockerOn ? <ShieldCheck size={16} /> : <ShieldOff size={16} />}
        {state.blockerOn && state.blocked > 0 && <span className="text-xs tabular-nums">{state.blocked}</span>}
      </button>
      <IconButton icon={Sparkles} label="Glassly AI (Ctrl/Cmd+J)" active={aiOpen} onClick={() => setAiOpen((o) => !o)} />
      {!mobile && (
        <IconButton icon={mode === 'vertical' ? PanelTop : PanelLeft}
          label={mode === 'vertical' ? 'Yatay sekmelere geç' : 'Dikey sekmelere geç'}
          onClick={() => setMode((m) => (m === 'vertical' ? 'horizontal' : 'vertical'))} />
      )}
    </div>
  );

  const omnibox = <Omnibox tab={tab} focusSignal={focusSignal} onOpenChange={setOmniOpen} />;

  return (
    <div className="flex h-full w-full gap-2 p-2">
      {mode === 'vertical' && (
        <aside className="glass drag relative z-20 flex w-[256px] shrink-0 flex-col gap-2 rounded-2xl p-2">
          <div className="flex h-8 items-center justify-between px-1"><WindowControls />{nav}</div>
          {omnibox}
          <div className="flex-1 min-h-0 flex flex-col gap-1">
            <button onClick={() => g.tabs.create()}
              className="no-drag flex h-9 items-center gap-2 rounded-xl px-2.5 text-white/60 transition-colors hover:bg-white/10 hover:text-white">
              <Plus size={15} /> Yeni sekme
            </button>
            <TabList tabs={state.tabs} activeId={state.activeId} vertical onReorder={reorder} />
          </div>
          <div className="flex justify-between border-t border-white/10 pt-2">{actions}</div>
        </aside>
      )}

      <div className="flex min-w-0 flex-1 flex-col gap-2">
        {mode === 'horizontal' && (
          <header className="glass drag relative z-20 flex flex-col gap-2 rounded-2xl p-2">
            <div className="flex h-9 items-center gap-3 pl-1">{!mobile && <WindowControls />}<TabList tabs={state.tabs} activeId={state.activeId} vertical={false} onReorder={reorder} /></div>
            {mobile ? (
              <>
                <div className="flex">{omnibox}</div>
                <div className="flex items-center justify-between">{nav}{actions}</div>
              </>
            ) : (
              <div className="flex items-center gap-2">{nav}{omnibox}{actions}</div>
            )}
          </header>
        )}

        <div className="flex min-h-0 flex-1 gap-2">
          <main ref={webRef} className={`glass relative min-w-0 flex-1 overflow-hidden rounded-2xl ${mobile && aiOpen ? 'hidden' : ''}`}>
            {isNew && tab && <NewTab key={tab.id} tabId={tab.id} />}
          </main>
          {aiOpen && (
            <AiPanel fixed={mobile} width={aiWidth} slotRef={aiRef} onWidth={setAiWidth} onDragging={setDragging} onClose={() => setAiOpen(false)} />
          )}
        </div>
      </div>

      <AnimatePresence>
        {toast && (
          <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 12 }}
            className="glass-pop fixed bottom-6 left-1/2 z-50 -translate-x-1/2 rounded-xl px-4 py-2 text-white/90" role="status">
            {toast}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
