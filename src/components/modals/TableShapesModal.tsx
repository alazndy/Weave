import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { PremiumModal } from '../ui/PremiumModal';
import type { DataTable } from '../../types';
import { bulkCount, MAX_BULK, type BulkResult } from '../../utils/bulkShapes';
import { SHAPE_KINDS, type ShapeKind } from '../../utils/shapes';

interface Props {
  tables: DataTable[];
  onCreate: (table: DataTable, kind: ShapeKind, text: string, columns: number) => BulkResult;
  onClose: () => void;
}

/** One shape for each row of a table. */
export function TableShapesModal({ tables, onCreate, onClose }: Props) {
  const { t } = useTranslation();
  const [tableId, setTableId] = useState(tables[0].id);
  const table = tables.find(x => x.id === tableId) ?? tables[0];
  const [kind, setKind] = useState<ShapeKind>('rect');
  const [text, setText] = useState<string | null>(null);
  const [columns, setColumns] = useState(5);
  const [done, setDone] = useState<BulkResult | null>(null);
  // until the user types, the text is the key column of the chosen table
  const shown = text ?? `{${table.columns[table.keyColumn]}}`;

  const field = 'w-full rounded-lg border border-white/10 bg-black/20 px-3 py-2 text-sm text-white outline-none focus:border-teal-500/50';
  const label = 'mb-1 block text-xs font-bold uppercase tracking-wider text-zinc-400';
  return (
    <PremiumModal isOpen title={t('bulk.title')} onClose={onClose} width="max-w-lg"
      footer={done
        ? <button type="button" className="rounded-lg bg-white/10 px-4 py-2 text-sm font-bold text-white hover:bg-white/20" onClick={onClose}>{t('bulk.close')}</button>
        : <button type="button" className="rounded-lg bg-white/10 px-4 py-2 text-sm font-bold text-white hover:bg-white/20" onClick={() => setDone(onCreate(table, kind, shown, columns))}>{t('bulk.create', { count: bulkCount(table) })}</button>}>
      <div data-testid="bulk-shapes" className="flex flex-col gap-4">
        {done ? (
          <p role="status" className="text-sm text-white">
            {t('bulk.done', { count: done.shapes.length })}
            {done.skipped > 0 && ` ${t('bulk.skipped', { count: done.skipped })}`}
            {done.capped && ` ${t('bulk.capped', { max: MAX_BULK })}`}
          </p>
        ) : (
          <>
            <p className="text-xs text-zinc-400">{t('bulk.hint')}</p>
            <div>
              <label className={label} htmlFor="bulk-table">{t('bulk.table')}</label>
              <select id="bulk-table" className={field} value={table.id} onChange={e => { setTableId(e.target.value); setText(null); }}>
                {tables.map(x => <option key={x.id} value={x.id}>{x.name}</option>)}
              </select>
            </div>
            <div>
              <label className={label} htmlFor="bulk-kind">{t('bulk.shape')}</label>
              <select id="bulk-kind" className={field} value={kind} onChange={e => setKind(e.target.value as ShapeKind)}>
                {SHAPE_KINDS.map(k => <option key={k} value={k}>{t(`shapes.kind.${k}`)}</option>)}
              </select>
            </div>
            <div>
              <label className={label} htmlFor="bulk-text">{t('bulk.text')}</label>
              <input id="bulk-text" className={field} value={shown} onChange={e => setText(e.target.value)} />
              <p className="mt-1 text-xs text-zinc-500">{t('bulk.columns', { names: table.columns.map(c => `{${c}}`).join(' ') })}</p>
            </div>
            <div>
              <label className={label} htmlFor="bulk-across">{t('bulk.across')}</label>
              <input id="bulk-across" type="number" min={1} max={30} className={field} value={columns} onChange={e => setColumns(Math.max(1, Math.min(30, Number(e.target.value) || 1)))} />
            </div>
          </>
        )}
      </div>
    </PremiumModal>
  );
}
