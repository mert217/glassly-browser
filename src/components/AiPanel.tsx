import type { RefObject } from 'react';
import { motion } from 'framer-motion';
import { FileText, RotateCw, Sparkles, X } from 'lucide-react';
import IconButton from './IconButton';

interface Props {
  width: number; fixed?: boolean; slotRef: RefObject<HTMLDivElement>;
  onWidth(w: number): void; onDragging(d: boolean): void; onClose(): void;
}

export const AI_MIN = 320;
export const AI_MAX = 760;

export default function AiPanel({ width, fixed, slotRef, onWidth, onDragging, onClose }: Props) {
  const startDrag = (e: React.PointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    onDragging(true);
  };
  const moveDrag = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
    onWidth(Math.min(AI_MAX, Math.max(AI_MIN, window.innerWidth - e.clientX - 8)));
  };
  const endDrag = (e: React.PointerEvent<HTMLDivElement>) => {
    e.currentTarget.releasePointerCapture(e.pointerId);
    onDragging(false);
  };

  return (
    <motion.aside
      initial={{ opacity: 0, x: 24 }} animate={{ opacity: 1, x: 0 }} transition={{ type: 'spring', stiffness: 420, damping: 36 }}
      style={{ width: fixed ? '100%' : width }} className="glass relative flex shrink-0 flex-col rounded-2xl"
    >
      <div
        role="separator" aria-orientation="vertical" aria-label="Paneli yeniden boyutlandır"
        onPointerDown={startDrag} onPointerMove={moveDrag} onPointerUp={endDrag}
        className={`no-drag absolute -left-2 top-0 z-10 h-full w-3 cursor-col-resize ${fixed ? 'hidden' : ''}`}
      >
        <div className="mx-auto mt-[45vh] h-10 w-1 rounded-full bg-white/20 transition-colors hover:bg-indigo-300/70" />
      </div>

      <header className="drag flex h-11 shrink-0 items-center gap-2 px-3">
        <Sparkles size={15} className="text-indigo-300" />
        <span className="flex-1 font-medium text-white/90">Glassly AI</span>
        <IconButton icon={FileText} label="Bu sayfayı özetle (Ctrl/Cmd+Shift+J)" onClick={() => window.glassly.ai.summarize()} />
        <IconButton icon={RotateCw} label="Paneli yenile" onClick={() => window.glassly.ai.reload()} />
        <IconButton icon={X} label="Paneli kapat" onClick={onClose} />
      </header>
      {/* Native ai.glassly.biz görünümü bu alanın üstüne yerleştirilir */}
      <div ref={slotRef} className="m-1.5 mt-0 min-h-0 flex-1 rounded-xl bg-black/20" />
    </motion.aside>
  );
}
