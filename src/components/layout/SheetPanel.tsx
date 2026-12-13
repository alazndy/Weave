import { useTranslation } from 'react-i18next';
import { FileText, Monitor } from 'lucide-react';
import type { PaperSize, ProjectMetadata } from '../../types';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';

export type SheetPanelKind = 'title' | 'layout';

interface Props {
  kind: SheetPanelKind;
  metadata: ProjectMetadata;
  /** `silent` = part of a change that already has its undo step. */
  onChange: (patch: Partial<ProjectMetadata>, opts?: { silent?: boolean }) => void;
  onCheckpoint: () => void;
  onEditFields: () => void;
  onArrange: () => void;
  /** Parts list of the open page; absent on drawing sheets, which have none here. */
  partsList?: { shown: boolean; set: (shown: boolean) => void };
}

const button = 'rounded-md border border-border px-3 py-1.5 text-xs hover:bg-accent aria-[pressed=true]:border-primary aria-[pressed=true]:bg-primary aria-[pressed=true]:text-primary-foreground';

export const SheetPanel = ({ kind, metadata, onChange, onCheckpoint, onEditFields, onArrange, partsList }: Props) => {
  const { t } = useTranslation();
  const check = (label: string, checked: boolean, set: (on: boolean) => void) => (
    <label className="flex items-center gap-2">
      <input type="checkbox" checked={checked} onChange={e => set(e.target.checked)} /> {label}
    </label>
  );
  const shownTitle = !metadata.hideTitleBlock;
  return (
    <div data-testid="sheet-panel" className="flex flex-col gap-3 overflow-y-auto p-3 text-sm">
      {kind === 'title' ? (<>
        {check(t('sheet.titleBlock'), shownTitle, on => onChange({ hideTitleBlock: !on }))}
        <label className="flex flex-col gap-1">
          {t('sheet.size', { percent: Math.round((metadata.legendScale ?? 1) * 100) })}
          <input type="range" min={30} max={300} step={5} value={Math.round((metadata.legendScale ?? 1) * 100)}
            onPointerDown={onCheckpoint} onKeyDown={onCheckpoint}
            onChange={e => onChange({ legendScale: Number(e.target.value) / 100 }, { silent: true })} />
        </label>
        <button type="button" className={button} onClick={onEditFields}>{t('sheet.editFields')}</button>
        <button type="button" className={button} onClick={() => onChange({ titleBlockPos: undefined, bomPos: undefined })}>{t('sheet.snap')}</button>
      </>) : (<>
        <label className="flex items-center justify-between gap-2">
          {t('left.paperSize')}
          <Select value={metadata.paperSize} onValueChange={(v: PaperSize) => onChange({ paperSize: v })}>
            <SelectTrigger className="h-8 w-28"><SelectValue /></SelectTrigger>
            <SelectContent>
              {(['A3', 'A4', 'A6'] as const).map(size => <SelectItem key={size} value={size}>{size}</SelectItem>)}
            </SelectContent>
          </Select>
        </label>
        <div role="group" aria-label={t('left.orientation')} className="grid grid-cols-2 gap-2">
          {(['landscape', 'portrait'] as const).map(o => (
            <button key={o} type="button" aria-pressed={metadata.orientation === o} onClick={() => onChange({ orientation: o })}
              className={`${button} flex items-center justify-center gap-2`}>
              {o === 'landscape' ? <Monitor size={13} aria-hidden /> : <FileText size={13} aria-hidden />} {t(`left.${o}`)}
            </button>
          ))}
        </div>
        {check(t('sheet.frame'), !metadata.hideFrame, on => onChange({ hideFrame: !on }))}
        {check(t('sheet.titleBlock'), shownTitle, on => onChange({ hideTitleBlock: !on }))}
        {partsList && check(t('sheet.partsList'), partsList.shown, partsList.set)}
        <button type="button" className={button} onClick={onArrange}>{t('sheet.arrange')}</button>
      </>)}
    </div>
  );
};
