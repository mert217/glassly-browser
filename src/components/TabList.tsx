import { AnimatePresence, Reorder } from 'framer-motion';
import { Globe, Moon, Plus, Sparkles, X } from 'lucide-react';
import { NEWTAB, type Tab } from '../types';

interface Props {
  tabs: Tab[]; activeId: number; vertical: boolean;
  onReorder(ids: number[]): void;
}

export default function TabList({ tabs, activeId, vertical, onReorder }: Props) {
  const g = window.glassly.tabs;
  return (
    <Reorder.Group
      axis={vertical ? 'y' : 'x'} values={tabs.map((t) => t.id)} onReorder={onReorder}
      className={vertical ? 'flex min-h-0 flex-1 flex-col gap-1 overflow-y-auto no-scrollbar' : 'no-drag flex min-w-0 flex-1 items-center gap-1 overflow-x-auto no-scrollbar'}
    >
      <AnimatePresence initial={false}>
        {tabs.map((t) => {
          const active = t.id === activeId;
          return (
            <Reorder.Item
              key={t.id} value={t.id} layout
              initial={{ opacity: 0, scale: 0.92 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.92 }}
              whileDrag={{ scale: 1.03, zIndex: 20 }} transition={{ type: 'spring', stiffness: 520, damping: 38 }}
              onClick={() => g.activate(t.id)}
              onAuxClick={(e: React.MouseEvent) => { if (e.button === 1) g.close(t.id); }}
              className={`group no-drag flex h-9 cursor-default items-center gap-2 rounded-xl px-2.5 transition-colors
                ${vertical ? '' : 'min-w-[120px] max-w-[210px] flex-1'}
                ${active ? 'bg-white/15 shadow-[inset_0_1px_0_rgba(255,255,255,0.12)]' : 'hover:bg-white/[0.07]'}
                ${t.sleeping ? 'opacity-60' : ''}`}
            >
              <span className="grid h-4 w-4 shrink-0 place-items-center">
                {t.loading ? (
                  <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-white/20 border-t-indigo-300" />
                ) : t.url === NEWTAB ? (
                  <Sparkles size={14} className="text-indigo-300" />
                ) : t.favicon ? (
                  <img src={t.favicon} alt="" className="h-4 w-4 rounded-sm" draggable={false} />
                ) : (
                  <Globe size={14} className="text-white/50" />
                )}
              </span>
              <span className={`min-w-0 flex-1 truncate ${active ? 'text-white' : 'text-white/70'}`}>{t.title || t.url}</span>
              {t.sleeping && <Moon size={12} className="shrink-0 text-indigo-300/80" aria-label="Uyuyor" />}
              {!t.sleeping && !active && t.url !== NEWTAB && (
                <button
                  title="Sekmeyi uyut" aria-label="Sekmeyi uyut"
                  onClick={(e) => { e.stopPropagation(); g.sleep(t.id); }}
                  className="hidden h-5 w-5 shrink-0 place-items-center rounded-md text-white/50 hover:bg-white/10 hover:text-white group-hover:grid"
                >
                  <Moon size={12} />
                </button>
              )}
              <button
                title="Sekmeyi kapat" aria-label="Sekmeyi kapat"
                onClick={(e) => { e.stopPropagation(); g.close(t.id); }}
                className={`h-5 w-5 shrink-0 place-items-center rounded-md text-white/50 hover:bg-white/10 hover:text-white ${active ? 'grid' : 'hidden group-hover:grid'}`}
              >
                <X size={12} />
              </button>
            </Reorder.Item>
          );
        })}
      </AnimatePresence>
      {!vertical && (
        <button
          title="Yeni sekme" aria-label="Yeni sekme" onClick={() => g.create()}
          className="no-drag grid h-8 w-8 shrink-0 place-items-center rounded-lg text-white/60 hover:bg-white/10 hover:text-white"
        >
          <Plus size={16} />
        </button>
      )}
    </Reorder.Group>
  );
}
