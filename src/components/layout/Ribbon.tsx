import React, { createContext, useContext } from 'react';
import { createPortal } from 'react-dom';
import type { LucideIcon } from 'lucide-react';
import { cn } from '@/lib/utils';

/** Where the canvas and the drawing sheet put their own tool groups: they keep their state, the ribbon shows them. */
export const RibbonSlot = createContext<HTMLElement | null>(null);
/** Where a drawing sheet puts the settings of what is selected on it. */
export const PropertiesSlot = createContext<HTMLElement | null>(null);

export function InRibbon({ children }: { children: React.ReactNode }) {
  const slot = useContext(RibbonSlot);
  return slot ? createPortal(children, slot) : null;
}

// groups come from three components; `order` puts them in one row in this order
export const GROUP = { create: 1, dimension: 2, view: 3, modify: 4, check: 5, models: 6, sheet: 7, page: 8, output: 9 } as const;

export const RibbonGroup = ({ name, order, children }: { name: string; order: number; children: React.ReactNode }) => (
  <div role="group" aria-label={name} style={{ order }} className="flex shrink-0 flex-col items-center justify-between border-r border-border px-1 py-1">
    <div className="flex items-center gap-0.5">{children}</div>
    <span className="text-[10px] uppercase tracking-wider text-muted-foreground" aria-hidden>{name}</span>
  </div>
);

interface ButtonProps {
  icon: LucideIcon;
  /** Short name under the icon. */
  text: string;
  /** Accessible name, when it says more than `text`. */
  label?: string;
  title?: string;
  active?: boolean;
  disabled?: boolean;
  onClick?: () => void;
}

export const RibbonButton = ({ icon: Icon, text, label, title, active, disabled, onClick }: ButtonProps) => (
  <button type="button" onClick={onClick} disabled={disabled} aria-label={label ?? title ?? text} title={title}
    aria-pressed={active} className={cn(
      'flex min-w-10 flex-col items-center gap-0.5 whitespace-nowrap rounded-md px-1 py-1 text-[11px] leading-tight transition-colors disabled:opacity-35',
      active ? 'bg-amber-500 font-semibold text-zinc-900' : 'hover:bg-accent hover:text-accent-foreground disabled:hover:bg-transparent',
    )}>
    <Icon size={18} aria-hidden />
    {text}
  </button>
);
