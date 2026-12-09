import { describe, it, expect } from 'vitest';
import type { ProjectModel } from '../types';
import type { DrawingGeometry } from './geometry';
import { assemblyParts, autoOffset, balloonAt, createAssemblyDrawing, moveOffset, partBounds } from './exploded';
import { relayout } from './createDrawing';
import { isPageDrawing } from './isPageDrawing';
import { project, type P3, type ViewKind } from './views';

const box = (min: P3, max: P3): DrawingGeometry => {
  const corners = [0, 1, 2, 3, 4, 5, 6, 7].map(i => [0, 1, 2].map(k => (i >> k) & 1 ? max[k] : min[k]) as P3);
  const views = {} as DrawingGeometry['views'];
  for (const kind of ['front', 'top', 'left', 'iso'] as ViewKind[]) {
    const pts = corners.map(c => project(kind, c));
    const us = pts.map(p => p[0]), vs = pts.map(p => p[1]);
    views[kind] = { visible: [pts], hidden: [], bounds: [Math.min(...us), Math.min(...vs), Math.max(...us), Math.max(...vs)] };
  }
  return { views, circles: [], points: [], min, max, volume: 0 };
};

const model = (id: string, part: string | null): ProjectModel => ({ id, name: id, step: id, assembly: { name: 'Frame', part } });
const models = [model('w', null), model('a', 'Plate'), model('b', 'Plate'), model('c', 'Bolt')];
const whole = box([0, 0, 0], [100, 40, 20]);
const partGs = [box([0, 0, 0], [40, 40, 20]), box([60, 0, 0], [100, 40, 20]), box([40, 10, 0], [60, 30, 20])];

describe('assembly parts', () => {
  it('numbers parts by name, one number for equal parts', () => {
    expect(assemblyParts(models, 'Frame').map(p => [p.model.id, p.part, p.no])).toEqual([['a', 'Plate', 1], ['b', 'Plate', 1], ['c', 'Bolt', 2]]);
  });
  it('is empty for an assembly that is gone', () => expect(assemblyParts(models, 'Other')).toEqual([]));
});

describe('offsets', () => {
  it('pushes a part away from the assembly centre', () => {
    expect(autoOffset(partGs[0], whole)).toEqual([-30, 0, 0]);
    expect(autoOffset(partGs[1], whole)).toEqual([30, 0, 0]);
  });
  it('moves a part on paper by exactly the dragged distance', () => {
    const moved = moveOffset([1, 2, 3], 10, -4, 0.5); // 10 mm right, 4 mm up on paper
    const [u0, v0] = project('iso', [1, 2, 3]), [u, v] = project('iso', moved);
    expect((u - u0) * 0.5).toBeCloseTo(10);
    expect((v - v0) * 0.5).toBeCloseTo(4);
  });
  it('shifts the part bounds with its offset', () => {
    const [a, b, c, d] = partGs[0].views.iso.bounds, [u, v] = project('iso', [5, 6, 7]);
    expect(partBounds(partGs[0], [5, 6, 7])).toEqual([a + u, b + v, c + u, d + v]);
  });
});

describe('assembly drawing', () => {
  const drawing = createAssemblyDrawing('w', 'Frame', whole, partGs, [420, 297], 'first');
  it('has one isometric view, an exploded view to its right, and fits the paper', () => {
    expect(drawing.views.map(v => v.kind)).toEqual(['iso']);
    expect(drawing.exploded!.x).toBeGreaterThan(drawing.views[0].x);
    expect(drawing.scale).toBeGreaterThan(0);
    expect(isPageDrawing(drawing)).toBe(true);
  });
  it('stays one view and one exploded view when the paper changes, keeping moved parts', () => {
    const edited = { ...drawing, exploded: { ...drawing.exploded!, offsets: { a: [1, 2, 3] as P3 }, balloons: { Plate: [10, 10] as [number, number] } } };
    const next = relayout(edited, whole, [297, 210], 'first', partGs);
    expect(next.views.map(v => v.kind)).toEqual(['iso']);
    expect(next.exploded!.offsets).toEqual({ a: [1, 2, 3] });
    expect(next.exploded!.balloons).toEqual({});
    expect(next.laidOutFor).toBe('297x210 first');
  });
  it('does not take an inherited key for a stored balloon', () => {
    expect(balloonAt({}, 'constructor', [5, 5])).toEqual([5, 5]);
    expect(balloonAt({ constructor: [1, 2] } as unknown as Record<string, [number, number]>, 'constructor', [5, 5])).toEqual([1, 2]);
  });
  it('refuses a broken exploded view from a project file', () => {
    expect(isPageDrawing({ ...drawing, exploded: { ...drawing.exploded, offsets: { a: [1, 2] } } })).toBe(false);
    expect(isPageDrawing({ ...drawing, exploded: { ...drawing.exploded, balloons: { Plate: ['x', 2] } } })).toBe(false);
    expect(isPageDrawing({ ...drawing, exploded: { assembly: 'Frame' } })).toBe(false);
  });
});
