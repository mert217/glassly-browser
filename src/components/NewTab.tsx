import { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { Gem, Search, Sparkles } from 'lucide-react';
import type { Site } from '../types';

const DEFAULTS: Site[] = [
  { url: 'https://github.com', title: 'GitHub', favicon: null, visits: 0 },
  { url: 'https://www.youtube.com', title: 'YouTube', favicon: null, visits: 0 },
  { url: 'https://tr.wikipedia.org', title: 'Vikipedi', favicon: null, visits: 0 },
  { url: 'https://news.ycombinator.com', title: 'Hacker News', favicon: null, visits: 0 }
];

function greeting(h: number) {
  if (h < 6) return 'İyi geceler';
  if (h < 12) return 'Günaydın';
  if (h < 18) return 'Tünaydın';
  return 'İyi akşamlar';
}

export default function NewTab({ tabId }: { tabId: number }) {
  const [now, setNow] = useState(new Date());
  const [q, setQ] = useState('');
  const [top, setTop] = useState<Site[]>([]);

  useEffect(() => {
    const i = setInterval(() => setNow(new Date()), 10_000);
    window.glassly.history.top().then(setTop);
    return () => clearInterval(i);
  }, []);

  const go = (text: string) => window.glassly.submit(tabId, text);
  const sites = [...top, ...DEFAULTS.filter((d) => !top.some((t) => t.url.includes(new URL(d.url).hostname.replace('www.', ''))))].slice(0, 8);

  return (
    <div className="grid h-full place-items-center overflow-y-auto p-6">
      <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5, ease: 'easeOut' }}
        className="flex w-full max-w-xl flex-col items-center">
        <div className="text-[84px] font-extralight leading-none tracking-tight text-white">
          {now.toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' })}
        </div>
        <div className="mt-3 text-base text-white/60">
          {greeting(now.getHours())} · {now.toLocaleDateString('tr-TR', { weekday: 'long', day: 'numeric', month: 'long' })}
        </div>

        <form onSubmit={(e) => { e.preventDefault(); go(q); setQ(''); }}
          className="glass mt-8 flex h-12 w-full items-center gap-3 rounded-2xl px-4 focus-within:border-indigo-300/50">
          {/^@ai\b/i.test(q) ? <Sparkles size={17} className="text-indigo-300" /> : <Search size={17} className="text-white/45" />}
          <input value={q} onChange={(e) => setQ(e.target.value)} autoFocus spellCheck={false} aria-label="Arama"
            placeholder="Web’de ara veya @ai ile Glassly AI’a sor"
            className="flex-1 bg-transparent text-[15px] text-white outline-none placeholder:text-white/35" />
        </form>

        <div className="mt-8 grid w-full grid-cols-4 gap-3">
          {sites.map((s) => (
            <button key={s.url} onClick={() => go(s.url)} title={s.url}
              className="glass group flex flex-col items-center gap-2 rounded-2xl px-2 py-4 transition-colors hover:bg-white/12">
              <span className="grid h-10 w-10 place-items-center overflow-hidden rounded-xl bg-white/10 text-base font-medium">
                {s.favicon ? <img src={s.favicon} alt="" className="h-6 w-6" /> : s.title.charAt(0).toUpperCase()}
              </span>
              <span className="w-full truncate text-center text-xs text-white/70">{s.title}</span>
            </button>
          ))}
        </div>

        <div className="mt-6 flex gap-3">
          <button onClick={() => go('https://glassly.biz')}
            className="glass flex items-center gap-2 rounded-xl px-4 py-2 text-white/80 transition-colors hover:bg-white/12">
            <Gem size={15} className="text-sky-300" /> glassly.biz
          </button>
          <button onClick={() => window.glassly.ai.ask('')}
            className="glass flex items-center gap-2 rounded-xl px-4 py-2 text-white/80 transition-colors hover:bg-white/12">
            <Sparkles size={15} className="text-indigo-300" /> Glassly AI’ı aç
          </button>
        </div>
      </motion.div>
    </div>
  );
}
