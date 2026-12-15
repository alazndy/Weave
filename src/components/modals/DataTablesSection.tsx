import { useRef } from 'react';
import { useTranslation } from 'react-i18next';
import type { DataTable } from '../../types';
import { readTable } from '../../utils/dataTable';

/** Excel and CSV tables of the project: shapes and parts are bound to their rows. */
export function DataTablesSection({ tables, onChange }: { tables: DataTable[]; onChange: (tables: DataTable[]) => void }) {
  const { t } = useTranslation();
  const adding = useRef<HTMLInputElement>(null);
  const refreshing = useRef<{ id: string; input: HTMLInputElement | null }>({ id: '', input: null });

  const load = async (file: File | undefined, id?: string) => {
    if (!file) return;
    try {
      const table = await readTable(file.name, await file.arrayBuffer(), id);
      const old = tables.find(x => x.id === id);
      // a refreshed table keeps its name and key column when the new file still has that column
      const next = old ? { ...table, name: old.name, keyColumn: old.keyColumn < table.columns.length ? old.keyColumn : 0 } : table;
      onChange(old ? tables.map(x => (x.id === id ? next : x)) : [...tables, next]);
    } catch (error) {
      console.error('Table not read', error);
      alert(t('data.readFailed'));
    }
  };

  const button = 'rounded-lg bg-white/5 px-3 py-2 text-sm font-bold text-zinc-300 hover:bg-white/10';
  const field = 'rounded-lg border border-white/10 bg-black/20 px-2 py-1.5 text-sm text-white outline-none focus:border-teal-500/50';
  return (
    <div role="group" aria-label={t('data.title')} className="flex flex-col gap-3 rounded-2xl border border-white/5 bg-white/5 p-4">
      <p className="text-sm font-bold text-white">{t('data.title')}</p>
      <p className="text-xs text-zinc-500">{t('data.hint')}</p>
      {tables.map(table => (
        <div key={table.id} data-testid="data-table" className="flex flex-wrap items-center gap-2">
          <span className="min-w-0 flex-1 truncate text-sm text-white" title={table.name}>{table.name}</span>
          <span className="text-xs text-zinc-500">{t('data.size', { rows: table.rows.length, columns: table.columns.length })}</span>
          <select aria-label={t('data.keyColumn')} value={table.keyColumn} className={field}
            onChange={e => onChange(tables.map(x => (x.id === table.id ? { ...x, keyColumn: Number(e.target.value) } : x)))}>
            {table.columns.map((c, i) => <option key={i} value={i}>{c}</option>)}
          </select>
          <button type="button" className={button} onClick={() => { refreshing.current.id = table.id; refreshing.current.input?.click(); }}>{t('data.refresh')}</button>
          <button type="button" className={button} onClick={() => { if (confirm(t('data.confirmDelete', { name: table.name }))) onChange(tables.filter(x => x.id !== table.id)); }}>{t('data.delete')}</button>
        </div>
      ))}
      <input ref={el => { refreshing.current.input = el; }} type="file" accept=".csv,.xlsx" hidden aria-label={t('data.refresh')}
        onChange={e => { load(e.target.files?.[0], refreshing.current.id); e.target.value = ''; }} />
      <input ref={adding} type="file" accept=".csv,.xlsx" hidden aria-label={t('data.add')} onChange={e => { load(e.target.files?.[0]); e.target.value = ''; }} />
      <div><button type="button" className={button} onClick={() => adding.current?.click()}>{t('data.add')}</button></div>
    </div>
  );
}
