import type { ProductTemplate } from '../types';

export type GroupBy = 'none' | 'category' | 'manufacturer';
export interface PartInfo { category?: string; manufacturer?: string; tags?: string[] }

/** "a, b ,a" → ["a","b"]: trimmed, no empty or repeated tags (case ignored when comparing). */
export function parseTags(text: string): string[] {
  const seen = new Set<string>();
  return text.split(/[,;\n]/).map(s => s.trim()).filter(s => s && !seen.has(s.toLowerCase()) && seen.add(s.toLowerCase()));
}

/** What a part is found by: name, model, description and the three info fields. */
export const matches = (t: ProductTemplate, query: string, tags: string[]) => {
  const q = query.trim().toLowerCase();
  const text = [t.name, t.modelNumber, t.description, t.category, t.manufacturer, ...(t.tags ?? [])].join('\n').toLowerCase();
  const own = (t.tags ?? []).map(x => x.toLowerCase());
  return (!q || text.includes(q)) && tags.every(x => own.includes(x.toLowerCase()));
};

/** Parts in groups by one field, named groups A–Z and the parts without a value last. */
export function group(list: ProductTemplate[], by: GroupBy): { name: string; parts: ProductTemplate[] }[] {
  if (by === 'none') return [{ name: '', parts: list }];
  const map = new Map<string, ProductTemplate[]>();
  for (const t of list) {
    const key = (t[by] ?? '').trim();
    map.set(key, [...(map.get(key) ?? []), t]);
  }
  return [...map].map(([name, parts]) => ({ name, parts })).sort((a, b) => (a.name === '' ? 1 : b.name === '' ? -1 : a.name.localeCompare(b.name)));
}

/** All values in use, for suggestions and filter chips. */
export const valuesOf = (list: ProductTemplate[], field: 'category' | 'manufacturer' | 'tags'): string[] =>
  [...new Set(list.flatMap(t => (field === 'tags' ? t.tags ?? [] : t[field] ? [t[field]!.trim()] : [])))].sort((a, b) => a.localeCompare(b));
