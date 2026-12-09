import React, { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import type { ProjectModel } from '../types';
import { MODEL_FILE, StepError, packStep, readModelFile, unpackStep } from './stepData';
import { loadMesh } from './loadMesh';
import type { ModelMesh } from './occ';
import { Viewer } from './Viewer';

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  models: ProjectModel[];
  onChange: React.Dispatch<React.SetStateAction<ProjectModel[]>>;
  theme: 'light' | 'dark';
  /** How many drawing pages use each model id. */
  usage: Record<string, number>;
  onCreateDrawing: (model: ProjectModel) => Promise<void>;
  /** A file dropped on the app window while this dialog was closed. */
  incoming?: File | null;
}

type Source = { bytes: () => Promise<Uint8Array>; add?: (bytes: Uint8Array) => Promise<void> };

const ModelsDialog: React.FC<Props> = ({ open, onOpenChange, models, onChange, theme, usage, onCreateDrawing, incoming }) => {
  const { t } = useTranslation();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [mesh, setMesh] = useState<ModelMesh | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const cancel = useRef<() => void>(() => {});
  useEffect(() => { if (incoming) { setError(null); setFile(incoming); } }, [incoming]);
  const drop = (e: React.DragEvent) => {
    const next = [...e.dataTransfer.files][0];
    if (!next) return;
    e.preventDefault();
    setError(null);
    setFile(next);
  };
  const selected = models.find(m => m.id === selectedId) ?? (file ? undefined : models[0]);
  const step = selected?.step;

  // One load at a time: a new file or selection, closing, or unmounting cancels the previous one.
  useEffect(() => {
    let alive = true;
    const source: Source | null = file
      ? {
          bytes: () => readModelFile(file),
          add: async bytes => {
            const model = { id: crypto.randomUUID(), name: file.name.replace(MODEL_FILE, ''), step: await packStep(bytes) };
            if (!alive) return;
            onChange(prev => [...prev, model]);
            setSelectedId(model.id);
            setFile(null);
          },
        }
      : step ? { bytes: () => unpackStep(step) } : null;
    setMesh(null);
    if (!source) return;
    setBusy(true);
    let stop = () => {};
    const run = async () => {
      const bytes = await source.bytes();
      if (!alive) return;
      const load = loadMesh(bytes);
      stop = load.cancel;
      const result = await load.result;
      if (!alive) return;
      if (source.add) await source.add(bytes);
      else setMesh(result);
    };
    cancel.current = () => {
      alive = false;
      stop();
      setBusy(false);
      setFile(null);
    };
    run()
      .catch(err => {
        if (!alive) return;
        setError(t(`models3d.error.${err instanceof StepError ? err.code : 'format'}`));
        setFile(null);
      })
      .finally(() => { if (alive) setBusy(false); });
    return () => { alive = false; stop(); setBusy(false); };
  }, [file, step]);

  const remove = (model: ProjectModel) => {
    const count = usage[model.id] ?? 0;
    if (!confirm(t(count ? 'drawing.used' : 'models3d.confirmDelete', { name: model.name, count }))) return;
    onChange(prev => prev.filter(m => m.id !== model.id));
    setSelectedId(null);
    setError(null);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex h-[85vh] w-[92vw] max-w-6xl flex-col gap-3" onDragOver={e => e.preventDefault()} onDrop={drop}>
        <DialogTitle>{t('models3d.title')}</DialogTitle>
        <DialogDescription>{t('models3d.hint')}</DialogDescription>
        <div className="flex min-h-0 flex-1 gap-4">
          <div className="flex w-56 shrink-0 flex-col gap-2 overflow-y-auto">
            <label className="cursor-pointer rounded-md bg-primary px-3 py-2 text-center text-sm font-medium text-primary-foreground focus-within:ring-2 focus-within:ring-ring">
              {t('models3d.add')}
              <input type="file" accept=".step,.stp,.sc,.f3d" data-testid="step-input" className="sr-only"
                onChange={e => {
                  const next = e.target.files?.[0];
                  e.target.value = '';
                  if (next) { setError(null); setFile(next); }
                }} />
            </label>
            <ul className="space-y-1">
              {models.map(model => (
                <li key={model.id}>
                  <button type="button" onClick={() => { setError(null); setSelectedId(model.id); }} aria-current={model.id === selected?.id}
                    className="w-full truncate rounded px-2 py-1 text-left text-sm hover:bg-accent aria-[current=true]:bg-accent">
                    {model.name}
                  </button>
                </li>
              ))}
            </ul>
          </div>
          <div className="flex min-w-0 flex-1 flex-col gap-2">
            {selected && (
              <div className="flex gap-2">
                <input aria-label={t('models3d.name')} value={selected.name}
                  onChange={e => onChange(prev => prev.map(m => m.id === selected.id ? { ...m, name: e.target.value } : m))}
                  className="min-w-0 flex-1 rounded-md border border-input bg-background px-2 py-1 text-sm" />
                <button type="button" disabled={busy}
                  onClick={() => onCreateDrawing(selected).catch(err => { console.error(err); setError(t('drawing.failed')); })}
                  className="rounded-md bg-primary px-3 py-1 text-sm font-medium text-primary-foreground disabled:opacity-50">
                  {t('drawing.create')}
                </button>
                <button type="button" onClick={() => remove(selected)}
                  className="rounded-md border border-border px-3 py-1 text-sm text-red-500 hover:bg-red-500/10">
                  {t('models3d.delete')}
                </button>
              </div>
            )}
            {error && <p role="alert" className="text-sm text-red-500">{error}</p>}
            {busy && (
              <div role="status" className="flex items-center gap-3 text-sm">
                <span className="h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent" />
                {t('models3d.loading')}
                <button type="button" onClick={() => cancel.current()} className="underline">{t('models3d.cancel')}</button>
              </div>
            )}
            {mesh && !busy && <div className="min-h-0 flex-1"><Viewer mesh={mesh} theme={theme} /></div>}
            {!selected && !busy && <p className="text-sm text-muted-foreground">{t('models3d.empty')}</p>}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
};

export default ModelsDialog;
