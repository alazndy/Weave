import type { ProjectModel } from '../types';

/** A design sent again from SolidCraft replaces its earlier model; `source` is the design name. */
export function upsertModel(models: ProjectModel[], source: string, step: string, extra: Partial<ProjectModel> = {}): ProjectModel[] {
  const { name, ...rest } = extra; // a name the user changed stays
  if (models.some(m => m.source === source)) return models.map(m => m.source === source ? { ...m, step, ...rest } : m);
  return [...models, { id: crypto.randomUUID(), name: name ?? source, source, step, ...rest }];
}
