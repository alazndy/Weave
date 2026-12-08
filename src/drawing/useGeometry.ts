import { useEffect, useState } from 'react';
import type { ProjectModel } from '../types';
import { unpackStep } from '../model3d/stepData';
import { loadDrawing } from '../model3d/loadMesh';
import type { DrawingGeometry } from './geometry';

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
