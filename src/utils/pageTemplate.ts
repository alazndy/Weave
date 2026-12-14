import type { ProjectMetadata } from '../types';

/** What a project shares with the next one: the company, the sheet and the title block's shape. */
const SHARED = ['docLanguage', 'companyName', 'companyLogo', 'preparedBy', 'checkedBy', 'approvedBy', 'technicalNotes',
  'paperSize', 'orientation', 'projection', 'scale', 'pixelScale', 'customFields', 'docNumbering', 'legendHeadings',
  'legendHidden', 'legendOrder', 'legendExtraOrder', 'legendSizes', 'legendScale', 'titleBlockPos', 'bomPos',
  'hideTitleBlock', 'hideFrame', 'hideBom'] as const satisfies readonly (keyof ProjectMetadata)[];

export interface PageTemplate { id: string; name: string; settings: Partial<ProjectMetadata> }
export interface PageTemplates { list: PageTemplate[]; defaultId?: string }

export const templateSettings = (metadata: ProjectMetadata): Partial<ProjectMetadata> =>
  structuredClone(Object.fromEntries(SHARED.filter(key => metadata[key] !== undefined).map(key => [key, metadata[key]])));
