import { useEffect, useRef, useState, type Dispatch, type SetStateAction } from 'react';
import { useTranslation } from 'react-i18next';
import type { ProjectModel } from '../types';
import { checkStepFile, packStep } from './stepData';
import { loadMesh } from './loadMesh';
import { upsertModel } from './upsertModel';

interface Taken { projectId: string; file: string; mtime: number; step: string }

interface InboxBridge {
  list(): Promise<{ file: string; name: string; mtime: number; assembly?: { name: string; part: string | null; id?: number } }[]>;
  read(file: string): Promise<Uint8Array>;
  finish(file: string, ok: boolean, mtime: number): Promise<void>;
  onChange(cb: () => void): () => void;
}
const bridge = () => (window as unknown as { electron?: { inbox?: InboxBridge } }).electron?.inbox;

/**
 * Takes models that SolidCraft dropped in the inbox folder into the open project.
 * A file is removed only after `saved` reports a stored project that contains it.
 */
export function useInbox(projectId: string | null, setModels: Dispatch<SetStateAction<ProjectModel[]>>) {
  const { t } = useTranslation();
  const [notice, setNotice] = useState<string | null>(null);
  const taken = useRef(new Map<string, Taken>());

  useEffect(() => {
    const inbox = bridge();
    if (!inbox || !projectId) return;
    let alive = true;
    let queue = Promise.resolve();
    taken.current.clear();

    const scan = async () => {
      for (const { file, name, mtime, assembly } of await inbox.list()) {
        if (!alive) return;
        if (taken.current.get(file)?.mtime === mtime) continue;
        try {
          const bytes = await inbox.read(file);
          checkStepFile(file, bytes);
          await loadMesh(bytes).result; // reject what cannot be shown before it enters the project
          const step = await packStep(bytes);
          if (!alive) return;
          taken.current.set(file, { projectId, file, mtime, step });
          if (assembly) {
            const part = assembly.part;
            const source = part === null ? `${assembly.name}~assembly` : `${assembly.name}~${assembly.id}`;
            const shown = part === null ? t('models3d.wholeAssembly', { name: assembly.name }) : `${assembly.name} / ${part}`;
            setModels(prev => upsertModel(prev, source, step, { name: shown, assembly: { name: assembly.name, part } }));
            if (part === null) setNotice(t('models3d.receivedAssembly', { name: assembly.name }));
          } else {
            setModels(prev => upsertModel(prev, name, step));
            setNotice(t('models3d.received', { name }));
          }
        } catch (error) {
          console.error('Inbox file rejected', error);
          if (!alive) return;
          await inbox.finish(file, false, mtime).catch(console.error);
          setNotice(t('models3d.rejected', { name }));
        }
      }
    };
    const run = () => { queue = queue.then(scan).catch(console.error); };
    run();
    const stop = inbox.onChange(run);
    return () => { alive = false; stop(); };
  }, [projectId]);

  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(null), 6000);
    return () => clearTimeout(timer);
  }, [notice]);

  const saved = (savedId: string, models: ProjectModel[]) => {
    for (const entry of [...taken.current.values()]) {
      if (entry.projectId !== savedId || !models.some(m => m.step === entry.step)) continue;
      taken.current.delete(entry.file);
      bridge()?.finish(entry.file, true, entry.mtime).catch(console.error);
    }
  };

  return { notice, saved };
}
