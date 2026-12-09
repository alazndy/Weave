import type { ProjectModel } from '../types';

/** Project files are untrusted: keep only entries with the expected shape. */
export const isProjectModel = (m: unknown): m is ProjectModel => {
  const x = m as Partial<ProjectModel> | null;
  const vec = (v: unknown) => Array.isArray(v) && v.length === 3 && v.every(n => typeof n === 'number' && Number.isFinite(n));
  return typeof x?.id === 'string' && typeof x.name === 'string' && typeof x.step === 'string'
    && (x.assembly === undefined || (typeof x.assembly?.name === 'string' && (x.assembly.part === null || typeof x.assembly.part === 'string')))
    && (x.ports === undefined || (Array.isArray(x.ports) && x.ports.every(p => typeof p?.id === 'string' && typeof p.label === 'string' && vec(p.p) && vec(p.n))));
};
