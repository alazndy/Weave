import React, { useState } from 'react';
import { ChevronDown, ChevronRight, FileText, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { Page } from '../../types';
import { cn } from '@/lib/utils';

const CARD = 'no-print absolute z-40 flex flex-col overflow-hidden rounded-xl border border-border bg-background/95 text-foreground shadow-xl backdrop-blur-md';

/** Pages and the layers of the open page, top left; closed until asked for. */
export const BrowserCard = ({ pages, activePageId, onSelectPage, children }: {
  pages: Page[]; activePageId: string; onSelectPage: (id: string) => void; children?: React.ReactNode;
}) => {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  return (
    <section data-testid="browser" className={cn(CARD, 'left-3 top-3', open && 'max-h-[70%] w-72')}>
      <button type="button" aria-expanded={open} onClick={() => setOpen(o => !o)}
        className="flex items-center gap-1.5 px-3 py-2 text-xs font-bold uppercase tracking-wider hover:bg-accent">
        {open ? <ChevronDown size={14} aria-hidden /> : <ChevronRight size={14} aria-hidden />}
        {t('panels.browser')}
      </button>
      {open && (
        <div className="flex min-h-0 flex-1 flex-col border-t border-border">
          <h3 className="px-3 pt-2 text-[10px] uppercase tracking-wider text-muted-foreground">{t('panels.pages')}</h3>
          <ul className="max-h-40 shrink-0 overflow-y-auto px-1 pb-1">
            {pages.map(p => (
              <li key={p.id}>
                <button type="button" aria-current={p.id === activePageId} onClick={() => onSelectPage(p.id)}
                  className="flex w-full items-center gap-1.5 rounded px-2 py-1 text-left text-sm hover:bg-accent aria-[current=true]:bg-accent">
                  <FileText size={13} aria-hidden /> <span className="truncate">{p.name}</span>
                </button>
              </li>
            ))}
          </ul>
          {children && (
            <div className="flex min-h-0 flex-1 flex-col border-t border-border">
              <h3 className="px-3 pt-2 text-[10px] uppercase tracking-wider text-muted-foreground">{t('right.layers')}</h3>
              {children}
            </div>
          )}
        </div>
      )}
    </section>
  );
};

/** What is selected, top right. Closing it keeps the selection. */
export const PropertiesCard = ({ onClose, children, title, closeLabel }: {
  onClose: () => void; children: React.ReactNode; title?: string; closeLabel?: string;
}) => {
  const { t } = useTranslation();
  return (
    <section data-testid="properties" className={cn(CARD, 'right-3 top-3 max-h-[75%] w-80')}>
      <header className="flex items-center justify-between border-b border-border px-3 py-1.5">
        <h2 className="text-xs font-bold uppercase tracking-wider">{title ?? t('right.properties')}</h2>
        <button type="button" onClick={onClose} aria-label={closeLabel ?? t('right.clearSelection')} title={closeLabel ?? t('right.clearSelection')} className="rounded p-1 hover:bg-accent"><X size={14} aria-hidden /></button>
      </header>
      <div className="flex min-h-0 flex-1 flex-col">{children}</div>
    </section>
  );
};
