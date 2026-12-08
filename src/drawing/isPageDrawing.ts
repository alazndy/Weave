import type { PageDrawing } from '../types';

const VIEWS = ['front', 'top', 'left', 'iso'];
const KINDS = ['horizontal', 'vertical', 'aligned', 'diameter'];
const num = (n: unknown) => typeof n === 'number' && Number.isFinite(n);
const point = (p: unknown) => Array.isArray(p) && p.length === 3 && p.every(num);
type Loose = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

/** Project files are untrusted: a drawing is used only when every field has the expected shape. */
export function isPageDrawing(value: unknown): value is PageDrawing {
  const d = value as Loose | null;
  return typeof d?.modelId === 'string' && num(d.scale) && d.scale > 0
    && (d.notes === undefined || typeof d.notes === 'string')
    && Array.isArray(d.views) && d.views.every((v: Loose) => VIEWS.includes(v?.kind) && num(v.x) && num(v.y))
    && Array.isArray(d.dimensions) && d.dimensions.every((m: Loose) =>
      typeof m?.id === 'string' && VIEWS.includes(m.view) && KINDS.includes(m.kind) && point(m.a)
      && (m.b === undefined || point(m.b)) && num(m.offset));
}
