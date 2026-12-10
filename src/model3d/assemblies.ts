import type { ProjectModel } from '../types';

export interface AssemblyGroup {
  name: string;
  /** One row per part name, with how many of that part the assembly holds. */
  rows: { part: string; count: number; models: ProjectModel[] }[];
  /** The assembly as one body, when it was sent. */
  whole?: ProjectModel;
}

/**
 * After an assembly is sent again: its models that were not in it any more are removed.
 * One the user has worked on (`keep`) stays, outside the assembly, so it is not counted.
 */
export const dropGone = (models: ProjectModel[], assembly: string, sent: Set<string>, keep: (m: ProjectModel) => boolean) =>
  models.flatMap(m => m.assembly?.name !== assembly || sent.has(m.source!) ? [m] : keep(m) ? [{ ...m, assembly: undefined }] : []);

/** Splits the project's models into loose ones and assemblies with a parts list. */
export function groupModels(models: ProjectModel[]): { loose: ProjectModel[]; assemblies: AssemblyGroup[] } {
  const loose: ProjectModel[] = [];
  const assemblies = new Map<string, AssemblyGroup>();
  for (const model of models) {
    if (!model.assembly) { loose.push(model); continue; }
    const group = assemblies.get(model.assembly.name) ?? { name: model.assembly.name, rows: [] };
    assemblies.set(model.assembly.name, group);
    if (model.assembly.part === null) { group.whole = model; continue; }
    const row = group.rows.find(r => r.part === model.assembly!.part);
    if (row) { row.count++; row.models.push(model); }
    else group.rows.push({ part: model.assembly.part, count: 1, models: [model] });
  }
  return { loose, assemblies: [...assemblies.values()] };
}
