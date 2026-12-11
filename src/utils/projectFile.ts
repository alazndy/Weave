import type { Page, ProductTemplate } from '../types';

const LISTS = ['instances', 'connections', 'zones', 'textNodes', 'comments', 'portCards', 'junctions'] as const;
const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isList = (v: unknown) => Array.isArray(v) && v.every(isObject);

/** Project files are untrusted: a missing list opens empty; a wrong shape rejects the file (null). */
export function readPages(raw: unknown[]): Page[] | null {
  if (!raw.every(p => isObject(p) && typeof p.id === 'string' && LISTS.every(k => p[k] === undefined || isList(p[k])))) return null;
  return (raw as Page[]).map(p => ({
    ...p,
    instances: p.instances ?? [], connections: p.connections ?? [], zones: p.zones ?? [],
    textNodes: p.textNodes ?? [], comments: p.comments ?? [],
  }));
}

export const areTemplates = (raw: unknown[]): raw is ProductTemplate[] =>
  raw.every(t => isObject(t) && typeof t.id === 'string' && isList(t.ports));
