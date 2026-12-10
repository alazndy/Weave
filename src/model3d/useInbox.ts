import { useEffect, useRef, useState, type Dispatch, type SetStateAction } from 'react';
import { useTranslation } from 'react-i18next';
import type { ProjectModel } from '../types';
import { checkStepFile, packStep } from './stepData';
import { loadMesh } from './loadMesh';
import { upsertModel } from './upsertModel';
import { dropGone } from './assemblies';

interface Taken { projectId: string; file: string; mtime: number; step: string; whole: boolean }

const sourceOf = ({ name, assembly }: Listed) =>
  !assembly ? name : `${assembly.name}~${assembly.part === null ? 'assembly' : assembly.id}`;

type Listed = { file: string; name: string; mtime: number; assembly?: { name: string; part: string | null; id?: number } };

interface InboxBridge {
  list(): Promise<Listed[]>;
  read(file: string): Promise<Uint8Array>;
  finish(file: string, ok: boolean, mtime: number): Promise<void>;
  onChange(cb: () => void): () => void;
}
const bridge = () => (window as unknown as { electron?: { inbox?: InboxBridge } }).electron?.inbox;

/**
 * Takes models that SolidCraft dropped in the inbox folder into the open project.
 * A file is removed only after `saved` reports a stored project that contains it.
 */
export function useInbox(
  projectId: string | null, setModels: Dispatch<SetStateAction<ProjectModel[]>>,
  /** Whether a model has a drawing of its own. */
  drawn: (modelId: string) => boolean = () => false,
) {
  const { t } = useTranslation();
  const [notice, setNotice] = useState<string | null>(null);
  const taken = useRef(new Map<string, Taken>());
  const hasDrawing = useRef(drawn);
  hasDrawing.current = drawn;

  useEffect(() => {
    const inbox = bridge();
    if (!inbox || !projectId) return;
    let alive = true;
    let queue = Promise.resolve();
    taken.current.clear();

    // The files of one assembly are applied together, so a save never sees half of it.
    const take = async (files: Listed[]) => {
      if (files.every(f => taken.current.get(f.file)?.mtime === f.mtime)) return;
      const read: (Listed & { step: string })[] = [];
      for (const item of files) {
        try {
          const bytes = await inbox.read(item.file);
          checkStepFile(item.file, bytes);
          await loadMesh(bytes).result; // reject what cannot be shown before it enters the project
          read.push({ ...item, step: await packStep(bytes) });
          if (!alive) return;
        } catch (error) {
          console.error('Inbox file rejected', error);
          if (!alive) return;
          await inbox.finish(item.file, false, item.mtime).catch(console.error);
          setNotice(t('models3d.rejected', { name: item.name }));
        }
      }
      if (!read.length) return;
      for (const { file, mtime, step, assembly } of read) {
        taken.current.set(file, { projectId, file, mtime, step, whole: assembly?.part === null });
      }
      const assembly = files[0].assembly;
      setModels(prev => {
        let next = prev;
        for (const item of read) {
          const part = item.assembly?.part;
          next = upsertModel(next, sourceOf(item), item.step, item.assembly && {
            name: part === null ? t('models3d.wholeAssembly', { name: item.assembly.name }) : `${item.assembly.name} / ${part}`,
            assembly: { name: item.assembly.name, part: part! },
          });
        }
        // a whole assembly left alone in the folder says nothing about its parts
        if (!assembly || !files.some(f => f.assembly!.part !== null)) return next;
        return dropGone(next, assembly.name, new Set(files.map(sourceOf)), m => !!m.ports?.length || hasDrawing.current(m.id));
      });
      if (!assembly) setNotice(t('models3d.received', { name: read[0].name }));
      else if (read.some(f => f.assembly!.part === null)) setNotice(t('models3d.receivedAssembly', { name: assembly.name }));
    };
    const scan = async () => {
      const groups = new Map<string, Listed[]>();
      for (const item of await inbox.list()) {
        const key = item.assembly ? `a:${item.assembly.name}` : `f:${item.file}`;
        groups.set(key, [...(groups.get(key) ?? []), item]);
      }
      for (const files of groups.values()) {
        if (!alive) return;
        await take(files);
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
    // the whole assembly goes first: while it is gone its parts wait, so left-over parts are never half an assembly
    for (const entry of [...taken.current.values()].sort((a, b) => Number(b.whole) - Number(a.whole))) {
      if (entry.projectId !== savedId || !models.some(m => m.step === entry.step)) continue;
      taken.current.delete(entry.file);
      bridge()?.finish(entry.file, true, entry.mtime).catch(console.error);
    }
  };

  return { notice, saved };
}
