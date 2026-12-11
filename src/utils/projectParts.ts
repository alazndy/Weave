import type { Page, ProductTemplate } from '../types';

/** The parts some page actually uses: all a project file needs to carry. */
export function usedParts(pages: Page[], parts: ProductTemplate[]): ProductTemplate[] {
  const used = new Set(pages.flatMap(p => p.instances.map(i => i.templateId)));
  return parts.filter(t => used.has(t.id));
}

/** The entries of `offered` whose id `owned` does not have yet. */
export function missingFrom(owned: ProductTemplate[], offered: ProductTemplate[]): ProductTemplate[] {
  const ids = new Set(owned.map(t => t.id));
  return offered.filter(t => !ids.has(t.id));
}
