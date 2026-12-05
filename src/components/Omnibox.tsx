import { useEffect, useMemo, useRef, useState } from 'react';
import { Globe, Search, Sparkles, Star } from 'lucide-react';
import { NEWTAB, type Suggestion, type Tab } from '../types';

interface Props { tab?: Tab; focusSignal: number; onOpenChange(open: boolean): void }

type Row =
  | { type: 'ai'; text: string }
  | { type: 'search'; text: string }
  | { type: 'url'; s: Suggestion };

function pretty(url: string) {
  try {
    const u = new URL(url);
    return u.host.replace(/^www\./, '') + (u.pathname !== '/' ? u.pathname : '') + u.search;
  } catch { return url; }
}

export default function Omnibox({ tab, focusSignal, onOpenChange }: Props) {
  const [focused, setFocused] = useState(false);
  const [value, setValue] = useState('');
  const [sugs, setSugs] = useState<Suggestion[]>([]);
  const [sel, setSel] = useState(0);
  const input = useRef<HTMLInputElement>(null);

  const shown = !tab || tab.url === NEWTAB ? '' : pretty(tab.url);
  useEffect(() => { if (!focused) setValue(shown); }, [shown, focused]);
  useEffect(() => { if (focusSignal) { input.current?.focus(); input.current?.select(); } }, [focusSignal]);

  const query = value.trim();
  const isAi = /^@ai\b/i.test(query);
  const open = focused && query.length > 0 && query !== shown;
  useEffect(() => onOpenChange(open), [open, onOpenChange]);

  useEffect(() => {
    if (!open || isAi) { setSugs([]); return; }
    const h = setTimeout(async () => { setSugs(await window.glassly.history.search(query)); setSel(0); }, 90);
    return () => clearTimeout(h);
  }, [query, open, isAi]);

  const rows = useMemo<Row[]>(() => {
    if (isAi) return [{ type: 'ai', text: query.replace(/^@ai\b\s*/i, '') }];
    return [{ type: 'search', text: query }, ...sugs.map((s): Row => ({ type: 'url', s }))];
  }, [isAi, query, sugs]);

  const go = (text: string) => {
    if (!tab) return;
    window.glassly.submit(tab.id, text);
    input.current?.blur();
  };
  const pick = (r: Row) => go(r.type === 'url' ? r.s.url : r.type === 'ai' ? `@ai ${r.text}` : r.text);

  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); setSel((s) => Math.min(s + 1, rows.length - 1)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setSel((s) => Math.max(s - 1, 0)); }
    else if (e.key === 'Enter') { e.preventDefault(); const r = open ? rows[sel] : undefined; r ? pick(r) : go(value); }
    else if (e.key === 'Escape') { setValue(shown); input.current?.blur(); }
  };

  return (
    <div className="no-drag relative min-w-0 flex-1">
      <div className={`flex h-9 items-center gap-2 rounded-xl border px-3 transition-colors
        ${focused ? 'border-indigo-300/50 bg-white/[0.12]' : 'border-white/10 bg-white/[0.06] hover:bg-white/10'}`}>
        {isAi ? <Sparkles size={15} className="shrink-0 text-indigo-300" /> : <Search size={15} className="shrink-0 text-white/45" />}
        <input
          ref={input} value={value} spellCheck={false} aria-label="Adres çubuğu"
          placeholder="Ara, adres gir veya @ai yaz"
          onChange={(e) => setValue(e.target.value)}
          onFocus={(e) => { setFocused(true); setValue(tab && tab.url !== NEWTAB ? tab.url : ''); requestAnimationFrame(() => e.target.select()); }}
          onBlur={() => setFocused(false)} onKeyDown={onKey}
          className="min-w-0 flex-1 bg-transparent text-[13px] text-white outline-none placeholder:text-white/35"
        />
      </div>

      {open && (
        <div className="glass-pop absolute left-0 top-11 z-50 w-[min(560px,calc(100vw-32px))] min-w-[300px] overflow-hidden rounded-2xl p-1.5" role="listbox">
          {rows.map((r, i) => (
            <button
              key={i} role="option" aria-selected={i === sel}
              onMouseDown={(e) => { e.preventDefault(); pick(r); }} onMouseEnter={() => setSel(i)}
              className={`flex w-full items-center gap-3 rounded-xl px-3 py-2 text-left ${i === sel ? 'bg-white/12' : ''}`}
            >
              {r.type === 'ai' ? <Sparkles size={15} className="shrink-0 text-indigo-300" />
                : r.type === 'search' ? <Search size={15} className="shrink-0 text-white/50" />
                : r.s.favicon ? <img src={r.s.favicon} alt="" className="h-4 w-4 shrink-0 rounded-sm" />
                : <Globe size={15} className="shrink-0 text-white/50" />}
              <span className="min-w-0 flex-1 truncate text-white/90">
                {r.type === 'ai' ? (r.text ? `Glassly AI’a sor: ${r.text}` : 'Glassly AI panelini aç')
                  : r.type === 'search' ? `“${r.text}” için ara`
                  : r.s.title || pretty(r.s.url)}
              </span>
              {r.type === 'url' && <span className="max-w-[40%] truncate text-white/40">{pretty(r.s.url)}</span>}
              {r.type === 'url' && r.s.kind === 'bookmark' && <Star size={12} className="shrink-0 fill-amber-300 text-amber-300" />}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
