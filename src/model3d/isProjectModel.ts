import type { ProjectModel } from '../types';

/** Project files are untrusted: keep only entries with the expected shape. */
export const isProjectModel = (m: unknown): m is ProjectModel => {
  const x = m as Partial<ProjectModel> | null;
  return typeof x?.id === 'string' && typeof x.name === 'string' && typeof x.step === 'string';
};
