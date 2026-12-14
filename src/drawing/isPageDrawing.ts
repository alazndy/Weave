import type { PageDrawing } from '../types';
import { GDT_SYMBOLS } from './gdt';

const VIEWS = ['front', 'top', 'left', 'iso'];
const KINDS = ['horizontal', 'vertical', 'aligned', 'diameter', 'radius', 'distance', 'angle', 'ordinate'];
/** Fields a kind cannot be drawn without. */
const NEEDS: Record<string, string[]> = { distance: ['b', 'c'], angle: ['b', 'c', 'd'], ordinate: ['b'] };
const sign = (n: unknown) => n === 1 || n === -1;
const num = (n: unknown) => typeof n === 'number' && Number.isFinite(n);
const point = (p: unknown) => Array.isArray(p) && p.length === 3 && p.every(num);
const record = (value: unknown, item: (v: unknown) => boolean) =>
  typeof value === 'object' && value !== null && !Array.isArray(value) && Object.values(value).every(item);
type Loose = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

/** Project files are untrusted: a drawing is used only when every field has the expected shape. */
export function isPageDrawing(value: unknown): value is PageDrawing {
  const d = value as Loose | null;
  return typeof d?.modelId === 'string' && num(d.scale) && d.scale > 0
    && (d.notes === undefined || typeof d.notes === 'string')
    && (d.callouts === undefined || (Array.isArray(d.callouts) && d.callouts.every((c: Loose) =>
      typeof c?.id === 'string' && typeof c.text === 'string' && num(c.x) && num(c.y)
      && (c.datum === undefined || typeof c.datum === 'boolean')
      && (c.gdt === undefined || (GDT_SYMBOLS.includes(c.gdt?.symbol) && typeof c.gdt.datums === 'string'
        && (c.gdt.diameter === undefined || typeof c.gdt.diameter === 'boolean')))
      && (c.finish === undefined || ['any', 'machined', 'raw'].includes(c.finish))
      && (c.tip === undefined || (Array.isArray(c.tip) && c.tip.length === 2 && c.tip.every(num))))))
    && (d.exploded === undefined || (typeof d.exploded?.assembly === 'string' && num(d.exploded.x) && num(d.exploded.y)
      && record(d.exploded.offsets, point) && record(d.exploded.balloons, p => Array.isArray(p) && p.length === 2 && p.every(num))))
    && (d.flat === undefined || (num(d.flat?.x) && num(d.flat.y) && num(d.flat.k) && d.flat.k >= 0 && d.flat.k <= 1))
    && (d.material === undefined || (typeof d.material?.id === 'string' && num(d.material.density) && d.material.density > 0))
    && [d.sections, d.details].every(list => list === undefined || Array.isArray(list))
    && (d.sections ?? []).every((s: Loose) => typeof s?.letter === 'string' && VIEWS.slice(0, 3).includes(s.parent)
      && [0, 1, 2].includes(s.axis) && (s.half === undefined || typeof s.half === 'boolean')
      && (s.steps === undefined || ([0, 1, 2].includes(s.steps?.along) && Array.isArray(s.steps.rest)
        && s.steps.rest.every((r: unknown) => Array.isArray(r) && r.length === 2 && r.every(num)))) && num(s.at) && num(s.x) && num(s.y))
    && (d.details ?? []).every((t: Loose) => typeof t?.letter === 'string' && VIEWS.slice(0, 3).includes(t.view)
      && point(t.center) && num(t.radius) && num(t.scale) && num(t.x) && num(t.y))
    && Array.isArray(d.views) && d.views.every((v: Loose) => VIEWS.includes(v?.kind) && num(v.x) && num(v.y))
    && Array.isArray(d.dimensions) && d.dimensions.every((m: Loose) =>
      typeof m?.id === 'string' && VIEWS.includes(m.view) && KINDS.includes(m.kind) && point(m.a)
      && ['b', 'c', 'd'].every(k => m[k] === undefined || point(m[k])) && (NEEDS[m.kind] ?? []).every(k => point(m[k]))
      && (m.kind !== 'angle' || (Array.isArray(m.side) && m.side.length === 2 && m.side.every(sign)))
      && ['text', 'prefix', 'suffix', 'thread', 'fit'].every(k => m[k] === undefined || typeof m[k] === 'string')
      && (m.depth === undefined || num(m.depth))
      && ['chamfer', 'upright'].every(k => m[k] === undefined || typeof m[k] === 'boolean')
      && (m.tol === undefined || (num(m.tol?.upper) && num(m.tol?.lower)))
      && num(m.offset));
}
