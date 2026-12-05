import type { LucideIcon } from 'lucide-react';

interface Props {
  icon: LucideIcon; label: string; onClick?: () => void;
  active?: boolean; disabled?: boolean; className?: string;
}

export default function IconButton({ icon: Icon, label, onClick, active, disabled, className = '' }: Props) {
  return (
    <button
      type="button" title={label} aria-label={label} onClick={onClick} disabled={disabled}
      className={`no-drag grid h-8 w-8 shrink-0 place-items-center rounded-lg transition-colors
        disabled:opacity-30 disabled:hover:bg-transparent
        ${active ? 'bg-white/15 text-white' : 'text-white/65 hover:bg-white/10 hover:text-white'} ${className}`}
    >
      <Icon size={16} strokeWidth={1.9} />
    </button>
  );
}
