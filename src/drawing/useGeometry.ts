import { useEffect, useState } from 'react';
import type { ProjectModel } from '../types';
import { unpackStep } from '../model3d/stepData';
import { loadDrawing, loadSection } from '../model3d/loadMesh';
import type { Axis } from './extraViews';
import type { DrawingGeometry, SectionGeometry } from './geometry';

// Keyed by the model's content, so an updated model is computed afresh. Not saved with the project.
const ready = new Map<string, DrawingGeometry>();
const pending = new Map<string, Promise<DrawingGeometry>>();

export function getGeometry(step: string): Promise<DrawingGeometry> {
  const done = ready.get(step);
  if (done) return Promise.resolve(done);
  let job = pending.get(step);
  if (!job) {
    job = unpackStep(step)
      .then(bytes => loadDrawing(bytes).result)
      .then(g => { ready.set(step, g); return g; })
      .finally(() => pending.delete(step));
    pending.set(step, job);
  }
  return job;
}

export function useGeometry(model: ProjectModel | undefined) {
  const step = model?.step;
  const [, setDone] = useState(0);
  const [failed, setFailed] = useState<string | null>(null);
  useEffect(() => {
    if (!step || ready.has(step)) return;
    let alive = true;
    getGeometry(step).then(
      () => { if (alive) setDone(n => n + 1); },
      error => { console.error('Drawing geometry failed', error); if (alive) setFailed(step); },
    );
    return () => { alive = false; };
  }, [step]);
  return { geometry: step ? ready.get(step) : undefined, failed: !!step && failed === step };
}

const sections = new Map<string, SectionGeometry>();
const sectionKey = (step: string, s: { axis: number; at: number; half?: boolean }) => `${s.axis}:${s.at}:${s.half ? 'half' : 'full'}:${step}`;

export async function getSection(step: string, s: { axis: Axis; at: number; half?: boolean }): Promise<SectionGeometry> {
  const key = sectionKey(step, s);
  let done = sections.get(key);
  if (!done) {
    done = await loadSection(await unpackStep(step), s.axis, s.at, s.half).result;
    sections.set(key, done);
  }
  return done;
}

/** The computed sections, in the order asked; an entry is undefined while it is being computed. */
export function useSections(model: ProjectModel | undefined, cuts: { axis: Axis; at: number; half?: boolean }[]) {
  const step = model?.step;
  const [, setDone] = useState(0);
  const wanted = step ? cuts.map(c => sectionKey(step, c)).join('|') : '';
  useEffect(() => {
    if (!step) return;
    let alive = true;
    for (const cut of cuts) {
      if (sections.has(sectionKey(step, cut))) continue;
      getSection(step, cut).then(
        () => { if (alive) setDone(n => n + 1); },
        error => console.error('Section failed', error),
      );
    }
    return () => { alive = false; };
  }, [wanted]);
  return cuts.map(c => step ? sections.get(sectionKey(step, c)) : undefined);
}
