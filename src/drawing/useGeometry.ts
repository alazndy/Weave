import { useEffect, useState } from 'react';
import type { ProjectModel } from '../types';
import { unpackStep } from '../model3d/stepData';
import { loadDrawing, loadExploded, loadFlat, loadSection } from '../model3d/loadMesh';
import type { Axis, Steps } from './extraViews';
import type { DrawingGeometry, SectionGeometry } from './geometry';
import type { P2, P3 } from './views';
import type { FlatPattern } from './unfold';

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
type Cut = { axis: Axis; at: number; half?: boolean; steps?: Steps };
const sectionKey = (step: string, s: Cut) => `${s.axis}:${s.at}:${s.half ? 'half' : 'full'}:${s.steps ? JSON.stringify(s.steps) : ''}:${step}`;

export async function getSection(step: string, s: Cut): Promise<SectionGeometry> {
  const key = sectionKey(step, s);
  let done = sections.get(key);
  if (!done) {
    done = await loadSection(await unpackStep(step), s.axis, s.at, s.half, s.steps).result;
    sections.set(key, done);
  }
  return done;
}

/** The computed sections, in the order asked; an entry is undefined while it is being computed. */
export function useSections(model: ProjectModel | undefined, cuts: Cut[]) {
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

const flats = new Map<string, FlatPattern | null>();

export async function getFlat(step: string, k: number): Promise<FlatPattern | null> {
  const key = `${k}:${step}`;
  let done = flats.get(key);
  if (done === undefined) {
    done = await loadFlat(await unpackStep(step), k).result;
    flats.set(key, done);
  }
  return done;
}

/** The flat pattern: undefined while computing or not asked for, null when the part is no bent sheet. */
export function useFlat(model: ProjectModel | undefined, k: number | undefined) {
  const step = model?.step;
  const [, setDone] = useState(0);
  const key = step && k !== undefined ? `${k}:${step}` : '';
  useEffect(() => {
    if (!step || k === undefined || flats.has(key)) return;
    let alive = true;
    getFlat(step, k).then(
      () => { if (alive) setDone(n => n + 1); },
      error => { console.error('Unfolding failed', error); flats.set(key, null); if (alive) setDone(n => n + 1); },
    );
    return () => { alive = false; };
  }, [key]);
  return key ? flats.get(key) : undefined;
}

export interface MovedPart { step: string; offset: P3 }

// the key holds a number per STEP text, not the text itself
const stepIds = new Map<string, number>();
const idOf = (step: string) => stepIds.get(step) ?? (stepIds.set(step, stepIds.size), stepIds.size - 1);
const exploded = new Map<string, P2[][]>();
const explodedKey = (parts: MovedPart[]) => parts.map(p => `${idOf(p.step)}@${p.offset.join(',')}`).join('|');

export async function getExploded(parts: MovedPart[]): Promise<P2[][]> {
  const key = explodedKey(parts);
  let done = exploded.get(key);
  if (!done) {
    done = await loadExploded(await Promise.all(parts.map(async p => ({ bytes: await unpackStep(p.step), offset: p.offset })))).result;
    exploded.set(key, done);
  }
  return done;
}

/** Lines of the moved parts. While they are recomputed the previous ones stay, so the view does not blink. */
export function useExploded(parts: MovedPart[] | undefined) {
  const wanted = parts ? explodedKey(parts) : '';
  const [shown, setShown] = useState<{ key: string; lines?: P2[][]; failed?: boolean }>({ key: '' });
  useEffect(() => {
    if (!parts?.length) return;
    let alive = true;
    getExploded(parts).then(
      lines => { if (alive) setShown({ key: wanted, lines }); },
      error => { console.error('Exploded view failed', error); if (alive) setShown({ key: wanted, failed: true }); },
    );
    return () => { alive = false; };
  }, [wanted]);
  const ready = exploded.get(wanted);
  return { lines: parts?.length ? ready ?? shown.lines : undefined, busy: !!parts?.length && !ready, failed: shown.key === wanted && !!shown.failed };
}

/** Geometry of several models at once; undefined until all are there. */
export function useGeometries(steps: string[]) {
  const [, setDone] = useState(0);
  const [failed, setFailed] = useState(false);
  const wanted = steps.map(idOf).join('|');
  useEffect(() => {
    let alive = true;
    setFailed(false);
    for (const step of steps) {
      if (ready.has(step)) continue;
      getGeometry(step).then(
        () => { if (alive) setDone(n => n + 1); },
        error => { console.error('Drawing geometry failed', error); if (alive) setFailed(true); },
      );
    }
    return () => { alive = false; };
  }, [wanted]);
  const all = steps.map(s => ready.get(s));
  return { geometries: all.every(Boolean) ? all as DrawingGeometry[] : undefined, failed };
}
