import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { ProjectMetadata } from '../../types';
import { loadPageTemplates, savePageTemplates } from '../../services/libraryStore';
import { templateSettings, type PageTemplates } from '../../utils/pageTemplate';

/** Saved sheet settings: apply one to this project, or make one the start of new projects. */
export function PageTemplatesSection({ form, onApply }: { form: ProjectMetadata; onApply: (settings: Partial<ProjectMetadata>) => void }) {
  const { t } = useTranslation();
  const [store, setStore] = useState<PageTemplates>({ list: [] });
  const [id, setId] = useState('');
  const [name, setName] = useState('');
  useEffect(() => { loadPageTemplates().then(setStore, error => console.error('Templates not loaded', error)); }, []);

  const keep = (next: PageTemplates) => {
    setStore(next);
    savePageTemplates(next).catch(() => alert(t('pageTemplates.saveFailed')));
  };
  const picked = store.list.find(p => p.id === id);
  const save = () => {
    const known = store.list.find(p => p.name === name.trim());
    const template = { id: known?.id ?? crypto.randomUUID(), name: name.trim(), settings: templateSettings(form) };
    keep({ ...store, list: [...store.list.filter(p => p.id !== template.id), template] });
    setId(template.id);
    setName('');
  };

  const field = 'rounded-lg border border-white/10 bg-black/20 px-3 py-2 text-sm text-white outline-none focus:border-teal-500/50';
  const button = 'rounded-lg bg-white/5 px-3 py-2 text-sm font-bold text-zinc-300 hover:bg-white/10 disabled:opacity-40';
  return (
    <div role="group" aria-label={t('pageTemplates.title')} className="flex flex-col gap-3 rounded-2xl border border-white/5 bg-white/5 p-4">
      <p className="text-sm font-bold text-white">{t('pageTemplates.title')}</p>
      <p className="text-xs text-zinc-500">{t('pageTemplates.hint')}</p>
      <div className="flex flex-wrap items-center gap-2">
        <select aria-label={t('pageTemplates.saved')} value={id} onChange={e => setId(e.target.value)} className={field}>
          <option value="">{t('pageTemplates.none')}</option>
          {store.list.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
        <button type="button" className={button} disabled={!picked} onClick={() => onApply(structuredClone(picked!.settings))}>{t('pageTemplates.apply')}</button>
        <button type="button" className={button} disabled={!picked} onClick={() => {
          if (!confirm(t('pageTemplates.confirmDelete', { name: picked!.name }))) return;
          keep({ list: store.list.filter(p => p.id !== id), defaultId: store.defaultId === id ? undefined : store.defaultId });
          setId('');
        }}>{t('pageTemplates.delete')}</button>
        <label className="flex items-center gap-2 text-xs text-zinc-300">
          <input type="checkbox" disabled={!picked} checked={!!picked && store.defaultId === id} onChange={e => keep({ ...store, defaultId: e.target.checked ? id : undefined })} />
          {t('pageTemplates.useForNew')}
        </label>
      </div>
      <div className="flex items-center gap-2">
        <input aria-label={t('pageTemplates.name')} placeholder={t('pageTemplates.name')} value={name} onChange={e => setName(e.target.value)} className={`${field} flex-1`} />
        <button type="button" className={button} disabled={!name.trim()} onClick={save}>{t('pageTemplates.save')}</button>
      </div>
    </div>
  );
}
