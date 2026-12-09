import { describe, it, expect } from 'vitest';
import { chooseLayout, scaleLabel } from './layout';
import { autoDimensions, axisLines, dimensionLabel } from './dimensions';
import { isPageDrawing } from './isPageDrawing';
import type { DrawingGeometry } from './geometry';
import type { P3 } from './views';

const lines = (w: number, h: number) => ({ visible: [], hidden: [], bounds: [0, 0, w, h] as [number, number, number, number] });
const part = (x: number, y: number, z: number, holes: P3[] = [], radius = 5): DrawingGeometry => ({
  views: { front: lines(x, z), top: lines(x, y), left: lines(y, z), iso: lines(x, y) },
  circles: holes.flatMap(h => [0, z].map(top => ({ center: [h[0], h[1], top] as P3, radius, axis: [0, 0, 1] as P3, full: true }))),
  points: [[0, 0, 0], [x, 0, 0]],
  min: [0, 0, 0],
  volume: 0,
  max: [x, y, z],
});
const area = { x: 10, y: 10, w: 277, h: 190 };
const box = (g: DrawingGeometry, layout: ReturnType<typeof chooseLayout>, kind: 'front' | 'top' | 'left' | 'iso') => {
  const v = layout.views.find(w => w.kind === kind)!;
  const [a, b, c, d] = g.views[kind].bounds;
  const w = (c - a) * layout.scale, h = (d - b) * layout.scale;
  return { x: v.x, y: v.y, l: v.x - w / 2, r: v.x + w / 2, t: v.y - h / 2, b: v.y + h / 2 };
};

describe('chooseLayout', () => {
  const g = part(60, 40, 10);
  it('uses a standard scale and keeps views on the area without overlap', () => {
    const layout = chooseLayout(g, area, 'first');
    expect([10, 5, 2, 1, 0.5, 0.2, 0.1, 0.05, 0.02, 0.01]).toContain(layout.scale);
    const boxes = layout.views.map(v => box(g, layout, v.kind));
    for (const b of boxes) {
      expect(b.l).toBeGreaterThanOrEqual(area.x);
      expect(b.r).toBeLessThanOrEqual(area.x + area.w);
      expect(b.t).toBeGreaterThanOrEqual(area.y);
      expect(b.b).toBeLessThanOrEqual(area.y + area.h);
    }
    boxes.forEach((a, i) => boxes.slice(i + 1).forEach(b =>
      expect(a.r <= b.l || b.r <= a.l || a.b <= b.t || b.b <= a.t).toBe(true)));
  });
  it('places views by projection method', () => {
    const first = chooseLayout(g, area, 'first'), third = chooseLayout(g, area, 'third');
    expect(box(g, first, 'top').y).toBeGreaterThan(box(g, first, 'front').y);
    expect(box(g, first, 'left').x).toBeGreaterThan(box(g, first, 'front').x);
    expect(box(g, third, 'top').y).toBeLessThan(box(g, third, 'front').y);
    expect(box(g, third, 'left').x).toBeLessThan(box(g, third, 'front').x);
  });
  it('falls back to the smallest scale for a huge part', () =>
    expect(chooseLayout(part(100000, 40, 10), area, 'first').scale).toBe(0.01));
  it('labels scales', () => expect([2, 1, 0.2].map(scaleLabel)).toEqual(['2:1', '1:1', '1:5']));
});

describe('dimensions', () => {
  const g = part(60, 40, 10, [[30, 20, 0]]);
  const labels = (geometry: DrawingGeometry) => autoDimensions(geometry).map(d => dimensionLabel(d, geometry));

  it('gives overall sizes once and the hole diameter once', () => expect(labels(g)).toEqual(['60', '10', '40', '⌀10']));
  it('counts equal holes, live', () => {
    const two = part(60, 40, 10, [[20, 20, 0], [40, 20, 0]]);
    expect(labels(two)).toContain('2× ⌀10');
    expect(dimensionLabel(autoDimensions(two)[3], part(60, 40, 10, [[20, 20, 0]]))).toBe('⌀10');
  });
  it('follows the overall size after an update', () =>
    expect(dimensionLabel(autoDimensions(g)[0], part(75, 40, 10))).toBe('75'));
  it('detaches when the hole moved, even if an equal hole exists elsewhere', () =>
    expect(dimensionLabel(autoDimensions(g)[3], part(60, 40, 10, [[10, 10, 0]]))).toBeNull());
  it('measures between two points and detaches when one is gone', () => {
    const d = { id: 'm', view: 'front' as const, kind: 'horizontal' as const, a: [0, 0, 0] as P3, b: [60, 0, 0] as P3, offset: 8 };
    expect(dimensionLabel(d, g)).toBe('60');
    expect(dimensionLabel(d, part(50, 40, 10))).toBeNull();
  });
});

describe('axisLines', () => {
  it('draws one axis for a through hole seen from the side, and none face-on', () => {
    const g = part(60, 40, 10, [[30, 20, 0]]);
    expect(axisLines(g, 'front')).toEqual([[[30, 0], [30, 10]]]);
    expect(axisLines(g, 'top')).toEqual([]);
  });
});

describe('isPageDrawing', () => {
  const good = { modelId: 'm', scale: 1, views: [{ kind: 'front', x: 1, y: 1, hidden: true }], dimensions: [] };
  it('accepts a drawing and rejects broken ones', () => {
    expect(isPageDrawing(good)).toBe(true);
    for (const bad of [null, {}, { ...good, scale: 'x' }, { ...good, views: [{ kind: 'nope', x: 1, y: 1 }] },
      { ...good, dimensions: [{ id: 'd', view: 'front', kind: 'horizontal' }] }]) expect(isPageDrawing(bad)).toBe(false);
  });
});
