import { Minus, Square, X } from 'lucide-react';

export default function WindowControls() {
  const g = window.glassly.win;
  const dot = 'no-drag grid h-3 w-3 place-items-center rounded-full text-black/60';
  return (
    <div className="group flex items-center gap-2 px-1">
      <button aria-label="Kapat" title="Kapat" onClick={g.close} className={`${dot} bg-[#ff5f57]`}>
        <X size={8} strokeWidth={3} className="opacity-0 group-hover:opacity-100" />
      </button>
      <button aria-label="Küçült" title="Küçült" onClick={g.minimize} className={`${dot} bg-[#febc2e]`}>
        <Minus size={8} strokeWidth={3} className="opacity-0 group-hover:opacity-100" />
      </button>
      <button aria-label="Büyüt" title="Büyüt" onClick={g.maximize} className={`${dot} bg-[#28c840]`}>
        <Square size={7} strokeWidth={3} className="opacity-0 group-hover:opacity-100" />
      </button>
    </div>
  );
}
