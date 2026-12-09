import { describe, it, expect } from 'vitest';
import { anchors, dimensionLabel, toleranceText, viewArcs, type Dimension } from './dimensions';
import { angleAt, angleSide, foot, offsetFor, towardsArc } from './smartDimension';
import { isPageDrawing } from './isPageDrawing';
import type { DrawingGeometry } from './geometry';
import type { P3 } from './views';

// front view: u = x, v = z
const p = (x: number, z: number): P3 => [x, 0, z];
const g = {
  points: [p(0, 0), p(30, 0), p(0, 12), p(30, 12), p(20, 20)],
  circles: [{ center: p(5, 5), radius: 4, axis: [0, 1, 0], full: false }],
} as unknown as DrawingGeometry;
const dim = (more: Partial<Dimension>): Dimension => ({ id: 'd', view: 'front', kind: 'distance', a: p(0, 0), offset: 5, ...more });

describe('distance between parallel edges', () => {
  it('is measured square to the first edge, not corner to corner', () => {
    expect(dimensionLabel(dim({ b: p(30, 0), c: p(30, 12) }), g)).toBe('12');
  });
  it('detaches when a corner is gone', () => {
    expect(dimensionLabel(dim({ b: p(30, 0), c: p(30, 13) }), g)).toBeNull();
  });
});

describe('angle between edges', () => {
  const edges = { kind: 'angle' as const, a: p(0, 0), b: p(30, 0), c: p(0, 0), d: p(20, 20) };
  it('prints the angle of the chosen side', () => {
    expect(dimensionLabel(dim({ ...edges, side: [1, 1] }), g)).toBe('45°');
    expect(dimensionLabel(dim({ ...edges, side: [-1, 1] }), g)).toBe('135°');
  });
  it('takes the side from where the cursor is', () => {
    expect(angleSide([1, 0], [1, 1], [3, 1])).toEqual([1, 1]);
    expect(angleSide([1, 0], [1, 1], [-3, 1])).toEqual([-1, 1]);
    expect(angleAt([0, 0], [10, 0], [5, 5], [5, 10])).toEqual([5, 0]);
    expect(angleAt([0, 0], [10, 0], [0, 5], [10, 5])).toBeNull();
    expect(foot([4, 7], [0, 0], [10, 0])).toEqual([4, 0]);
  });
});

describe('radius of an arc', () => {
  it('prints R and survives while the arc exists', () => {
    expect(dimensionLabel(dim({ kind: 'radius', a: p(5, 5), radius: 4 }), g)).toBe('R4');
    expect(anchors(dim({ kind: 'radius', a: p(5, 5), radius: 3 }), g)).toBeNull();
    expect(viewArcs(g, 'front')).toHaveLength(1);
    expect(viewArcs(g, 'top')).toHaveLength(0);
  });
});

describe('saved files', () => {
  const drawing = (m: object) => ({ modelId: 'm', scale: 1, views: [], dimensions: [{ id: 'd', view: 'front', a: [0, 0, 0], offset: 1, ...m }] });
  it('accepts the new kinds only with their fields', () => {
    const z = [0, 0, 0];
    expect(isPageDrawing(drawing({ kind: 'distance', b: z, c: z }))).toBe(true);
    expect(isPageDrawing(drawing({ kind: 'angle', b: z, c: z, d: z, side: [1, -1] }))).toBe(true);
    expect(isPageDrawing(drawing({ kind: 'angle', b: z, c: z, d: z }))).toBe(false);
    expect(isPageDrawing(drawing({ kind: 'radius', radius: 2 }))).toBe(true);
    expect(isPageDrawing(drawing({ kind: 'distance', b: z, c: 'x' }))).toBe(false);
  });
});

describe('radius leader', () => {
  it('points at the middle of the arc, in whichever corner it is', () => {
    // a quarter arc in the lower-left of its centre (view coordinates, v up)
    const quarter = [180, 225, 270].map(t => [Math.cos(t * Math.PI / 180) * 4, Math.sin(t * Math.PI / 180) * 4] as [number, number]);
    const [u, v] = towardsArc([0, 0], [quarter]);
    expect(u).toBeCloseTo(-Math.SQRT1_2);
    expect(v).toBeCloseTo(-Math.SQRT1_2);
    expect(offsetFor('diameter', [0, 0], [0, 0], [-10, 0], 4, [-1, 0])).toBe(6);
  });
});

describe('text, tolerance and hole callouts', () => {
  const linear = (more: Partial<Dimension>): Dimension => dim({ kind: 'horizontal', a: p(0, 0), b: p(30, 0), ...more });
  it('keeps the measured value unless the user typed one', () => {
    expect(dimensionLabel(linear({}), g)).toBe('30');
    expect(dimensionLabel(linear({ text: '30 REF' }), g)).toBe('30 REF');
    expect(dimensionLabel(linear({ prefix: '~', suffix: ' mm' }), g)).toBe('~30 mm');
  });
  it('a typed value never hides a detached dimension', () => {
    expect(dimensionLabel(linear({ b: p(31, 0), text: 'X' }), g)).toBeNull();
  });
  it('writes tolerances as plus-minus or as deviations', () => {
    expect(toleranceText({ upper: 0.1, lower: -0.1 })).toEqual({ symmetric: '±0.1' });
    expect(toleranceText({ upper: 0.1, lower: -0.05 })).toEqual({ upper: '+0.1', lower: '-0.05' });
    expect(toleranceText({ upper: 0, lower: -0.02 })).toEqual({ upper: '0', lower: '-0.02' });
    expect(toleranceText(undefined)).toBeNull();
  });
  it('a hole callout has a thread instead of the diameter, and a depth', () => {
    const hole = dim({ kind: 'diameter', a: p(5, 5), radius: 4 });
    expect(dimensionLabel({ ...hole, thread: 'M8×1.25' }, g)).toBe('M8×1.25');
    expect(dimensionLabel({ ...hole, depth: 12 }, g)).toBe('⌀8 ↧12');
    expect(dimensionLabel({ ...hole, thread: 'M8', depth: 12.5 }, g)).toBe('M8 ↧12.5');
  });
  it('saved files keep these fields only when they have the right shape', () => {
    const z = [0, 0, 0];
    const make = (m: object) => ({ modelId: 'm', scale: 1, views: [], dimensions: [{ id: 'd', view: 'front', kind: 'horizontal', a: z, b: z, offset: 1, ...m }] });
    expect(isPageDrawing(make({ text: 'x', tol: { upper: 0.1, lower: -0.1 }, depth: 3 }))).toBe(true);
    expect(isPageDrawing(make({ tol: { upper: 'x', lower: 0 } }))).toBe(false);
    expect(isPageDrawing(make({ text: 4 }))).toBe(false);
  });
});
