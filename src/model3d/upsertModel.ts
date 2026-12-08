import type { ProjectModel } from '../types';

/** A design sent again from SolidCraft replaces its earlier model; `source` is the design name. */
export function upsertModel(models: ProjectModel[], source: string, step: string): ProjectModel[] {
  if (models.some(m => m.source === source)) return models.map(m => m.source === source ? { ...m, step } : m);
  return [...models, { id: crypto.randomUUID(), name: source, source, step }];
}
