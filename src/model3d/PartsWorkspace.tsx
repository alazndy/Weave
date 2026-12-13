import React, { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Box, FilePlus2, Layers, MapPin, Shapes } from 'lucide-react';
import { GROUP, InRibbon, RibbonButton, RibbonGroup } from '../components/layout/Ribbon';
import type { ModelPort, ProductTemplate, ProjectModel } from '../types';
import { MODEL_FILE, StepError, packStep, readModelFile, unpackStep } from './stepData';
import { loadMesh } from './loadMesh';
import type { ModelMesh } from './occ';
import { Viewer } from './Viewer';
import { groupModels } from './assemblies';
import { buildTemplate, projectBounds, type View } from './ports';
import { renderView } from './snapshot';

interface Props {
  onClose: () => void;
  models: ProjectModel[];
  onChange: React.Dispatch<React.SetStateAction<ProjectModel[]>>;
  theme: 'light' | 'dark';
  /** How many drawing pages use each model id. */
  usage: Record<string, number>;
  onCreateDrawing: (model: ProjectModel) => Promise<void>;
  onCreateAssemblyDrawing: (assembly: string) => Promise<void>;
  /** A file dropped on the app window; `onIncomingTaken` keeps it from loading twice. */
  incoming?: File | null;
  onIncomingTaken: () => void;
  /** Pixels per mm of the project, to size a part made from a view. */
  pixelScale: number;
  /** A part made from a view of the model; the owner opens it for editing. */
  onCreateTemplate: (template: ProductTemplate) => void;
}

type Source = { bytes: () => Promise<Uint8Array>; add?: (bytes: Uint8Array) => Promise<void> };

const PartsWorkspace: React.FC<Props> = ({ onClose, onIncomingTaken, models, onChange, theme, usage, onCreateDrawing, onCreateAssemblyDrawing, incoming, pixelScale, onCreateTemplate }) => {
  const { t } = useTranslation();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [mesh, setMesh] = useState<ModelMesh | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const cancel = useRef<() => void>(() => {});
  useEffect(() => { if (incoming) { setError(null); setFile(incoming); onIncomingTaken(); } }, [incoming]);
  const input = useRef<HTMLInputElement>(null);
  const drop = (e: React.DragEvent) => {
    const next = [...e.dataTransfer.files][0];
    if (!next) return;
    e.preventDefault();
    e.stopPropagation(); // the window handler would load it again
    setError(null);
    setFile(next);
  };
  const [placing, setPlacing] = useState(false);
  const [view, setView] = useState<View>('front');
  const setPorts = (id: string, change: (ports: ModelPort[]) => ModelPort[]) =>
    onChange(prev => prev.map(m => m.id === id ? { ...m, ports: change(m.ports ?? []) } : m));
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

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return;
      if (placing) setPlacing(false); else onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [placing, onClose]);

  const { loose, assemblies } = groupModels(models);
  // the assembly of the selected model, or the only one there is
  const assembly = assemblies.find(a => a.name === selected?.assembly?.name) ?? (assemblies.length === 1 ? assemblies[0] : undefined);
  const failed = (err: unknown) => { console.error(err); setError(t('drawing.failed')); };

  const makePart = () => {
    if (!selected || !mesh) return;
    try {
      const bounds = projectBounds(mesh.positions, view);
      onCreateTemplate(buildTemplate({
        name: selected.name, image: renderView(mesh, view, bounds), view, bounds, ports: selected.ports ?? [], pixelScale,
      }));
    } catch (err) {
      console.error(err);
      setError(t('models3d.noWebgl'));
    }
  };

  const remove = (model: ProjectModel) => {
    const count = usage[model.id] ?? 0;
    if (!confirm(t(count ? 'drawing.used' : 'models3d.confirmDelete', { name: model.name, count }))) return;
    onChange(prev => prev.filter(m => m.id !== model.id));
    setSelectedId(null);
    setError(null);
  };

  const row = (key: string, label: string, ids: string[], first: ProjectModel) => (
    <li key={key}>
      <button type="button" onClick={() => { setError(null); setSelectedId(first.id); }} aria-current={ids.includes(selected?.id ?? '')}
        className="w-full truncate rounded px-2 py-1 text-left text-sm hover:bg-accent aria-[current=true]:bg-accent">
        {label}
      </button>
    </li>
  );

  return (
    <section data-testid="parts-workspace" aria-label={t('models3d.title')} onDragOver={e => e.preventDefault()} onDrop={drop}
      className="absolute inset-0 z-10 flex flex-col gap-3 bg-background p-3 text-foreground">
      <input ref={input} type="file" accept=".step,.stp,.sc,.f3d" data-testid="step-input" className="sr-only" tabIndex={-1} aria-hidden
        onChange={e => {
          const next = e.target.files?.[0];
          e.target.value = '';
          if (next) { setError(null); setFile(next); }
        }} />
      <InRibbon>
        <RibbonGroup name={t('ribbon.get')} order={GROUP.create}>
          <RibbonButton icon={FilePlus2} text={t('ribbon.openModel')} label={t('models3d.add')} onClick={() => input.current?.click()} />
        </RibbonGroup>
        <RibbonGroup name={t('ribbon.prepare')} order={GROUP.dimension}>
          <RibbonButton icon={MapPin} text={t('ribbon.port')} label={t('models3d.ports.add')} active={placing} disabled={!mesh || busy} onClick={() => setPlacing(p => !p)} />
          <RibbonButton icon={Box} text={t('ribbon.makePart')} label={t('models3d.ports.create', { view: t(`models3d.view.${view}`) })}
            disabled={!mesh || busy || (selected?.ports ?? []).length === 0} onClick={makePart} />
        </RibbonGroup>
        <RibbonGroup name={t('ribbon.drawing')} order={GROUP.view}>
          <RibbonButton icon={Shapes} text={t('ribbon.partDrawing')} label={t('drawing.create')} disabled={!selected || busy}
            onClick={() => { if (selected) onCreateDrawing(selected).catch(failed); }} />
          <RibbonButton icon={Layers} text={t('ribbon.assemblyDrawing')} label={t('models3d.createAssemblyDrawing')} disabled={!assembly?.whole || busy}
            onClick={() => { if (assembly) onCreateAssemblyDrawing(assembly.name).catch(failed); }} />
        </RibbonGroup>
      </InRibbon>
      <p className="text-xs text-muted-foreground">{t('models3d.hint')}</p>
      <div className="flex min-h-0 flex-1 gap-4">
        <div className="flex w-56 shrink-0 flex-col gap-2 overflow-y-auto">
          <ul className="space-y-1">{loose.map(m => row(m.id, m.name, [m.id], m))}</ul>
          {assemblies.map(group => (
            <section key={group.name} aria-label={group.name} className="space-y-1">
              <h3 className="truncate px-2 pt-2 text-xs font-semibold uppercase text-muted-foreground">{group.name}</h3>
              <ul className="space-y-1">
                {group.whole && row(group.whole.id, t('models3d.wholeShort'), [group.whole.id], group.whole)}
                {group.rows.map(r => row(`${group.name}/${r.part}`, `${r.part}${r.count > 1 ? ` × ${r.count}` : ''}`, r.models.map(m => m.id), r.models[0]))}
              </ul>
            </section>
          ))}
        </div>
          <div className="flex min-w-0 flex-1 flex-col gap-2">
            {selected && (
              <div className="flex gap-2">
                <input aria-label={t('models3d.name')} value={selected.name}
                  onChange={e => onChange(prev => prev.map(m => m.id === selected.id ? { ...m, name: e.target.value } : m))}
                  className="min-w-0 flex-1 rounded-md border border-input bg-background px-2 py-1 text-sm" />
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
            {mesh && !busy && selected && (
              <div className="flex min-h-0 flex-1 gap-3">
                <div className="min-w-0 flex-1">
                  <Viewer mesh={mesh} theme={theme} ports={selected.ports} placing={placing} view={view} onViewChange={setView}
                    onPlace={(p, n) => setPorts(selected.id, list => {
                      const used = new Set(list.map(x => x.label));
                      let k = list.length + 1;
                      while (used.has(`P${k}`)) k++;
                      return [...list, { id: crypto.randomUUID(), label: `P${k}`, p, n }];
                    })} />
                </div>
                <aside className="flex w-56 shrink-0 flex-col gap-2 overflow-y-auto" aria-label={t('models3d.ports.title')}>
                  <h3 className="text-sm font-medium">{t('models3d.ports.title')}</h3>
                  <p className="text-xs text-muted-foreground">{t(placing ? 'models3d.ports.clickHint' : 'models3d.ports.hint')}</p>
                  <ul className="space-y-1">
                    {(selected.ports ?? []).map(port => (
                      <li key={port.id} className="flex gap-1">
                        <input aria-label={t('models3d.ports.label')} value={port.label}
                          onChange={e => setPorts(selected.id, list => list.map(x => x.id === port.id ? { ...x, label: e.target.value } : x))}
                          className="min-w-0 flex-1 rounded border border-input bg-background px-2 py-0.5 text-sm" />
                        <button type="button" aria-label={t('models3d.ports.remove', { name: port.label })}
                          onClick={() => setPorts(selected.id, list => list.filter(x => x.id !== port.id))}
                          className="rounded border border-border px-2 text-sm text-red-500 hover:bg-red-500/10">×</button>
                      </li>
                    ))}
                  </ul>
                  <p className="text-xs text-muted-foreground">{t('models3d.ports.createHint')}</p>
                </aside>
              </div>
            )}
            {!selected && !busy && <p className="text-sm text-muted-foreground">{t('models3d.empty')}</p>}
          </div>
      </div>
    </section>
  );
};

export default PartsWorkspace;
