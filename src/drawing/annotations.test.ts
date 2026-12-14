import { describe, it, expect } from 'vitest';
import { dimensionLabel, dimensionTolerance, toleranceText, type Dimension } from './dimensions';
import { threadMajor, threadArc, threadSides, finishSymbol, hatchSegments } from './annotations';
import type { DrawingGeometry } from './geometry';

const g = { views: {} as DrawingGeometry['views'], min: [0, 0, 0], max: [20, 10, 10], volume: 0,
  points: [[0, 0, 0], [20, 0, 0], [20, 0, 2], [18, 0, 0], [0, 0, 2]],
  circles: [{ center: [10, 0, 5], axis: [0, 1, 0], radius: 3.4, full: true }, { center: [10, 10, 5], axis: [0, 1, 0], radius: 3.4, full: true }] } as DrawingGeometry;
const base = { id: 'd', view: 'front', offset: 8 } as const;
const width: Dimension = { ...base, kind: 'horizontal', a: [0, 0, 0], b: [20, 0, 0] };

describe('fit on a dimension', () => {
  it('prints the class and gives its deviations from the measured size', () => {
    expect(dimensionLabel({ ...width, fit: 'H7' }, g)).toBe('20 H7');
    expect(dimensionTolerance({ ...width, fit: 'H7' }, g)).toEqual({ upper: 0.021, lower: 0 });
  });
  it('prints deviations to the micron', () => {
    expect(toleranceText({ upper: 0.015, lower: 0 })).toEqual({ upper: '+0.015', lower: '0' });
    expect(toleranceText({ upper: 0.0065, lower: -0.0065 })).toEqual({ symmetric: '±0.0065' });
  });
  it('lets typed deviations win, and an unknown class leaves them to the user', () => {
    expect(dimensionTolerance({ ...width, fit: 'H7', tol: { upper: 1, lower: -1 } }, g)).toEqual({ upper: 1, lower: -1 });
    expect(dimensionTolerance({ ...width, fit: 'z9' }, g)).toBeUndefined();
    expect(dimensionLabel({ ...width, fit: 'z9' }, g)).toBe('20 z9');
  });
});

describe('chamfer dimension', () => {
  it('prints length × angle from the slanted edge', () => {
    expect(dimensionLabel({ ...base, kind: 'aligned', a: [18, 0, 0], b: [20, 0, 2], chamfer: true }, g)).toBe('2×45°');
    expect(dimensionLabel({ ...base, kind: 'aligned', a: [0, 0, 2], b: [20, 0, 0], chamfer: true }, g)).toBe('20×5.71°');
  });
});

describe('thread drawing (ISO 6410)', () => {
  it('reads the nominal size of a metric thread', () => {
    expect([threadMajor('M8'), threadMajor('M8×1.25'), threadMajor(' m2.5 x0.45'), threadMajor('G1/2'), threadMajor(undefined)]).toEqual([8, 8, 2.5, null, null]);
  });
  it('draws three quarters of a circle', () => expect(threadArc([10, 10], 4)).toBe('M14 10A4 4 0 1 1 10 6'));
  it('draws two lines along a hole seen from the side', () => {
    expect(threadSides(g, 'left', [10, 0, 5], 3.4, 8)).toHaveLength(2);
    expect(threadSides(g, 'front', [10, 0, 5], 3.4, 8)).toEqual([]);
  });
});

describe('surface finish symbol (ISO 1302)', () => {
  it('differs for machined, unmachined and any process', () => {
    const [any, machined, raw] = (['any', 'machined', 'raw'] as const).map(k => finishSymbol(k, [0, 0]));
    expect(any).toMatch(/^M/);
    expect(machined.length).toBeGreaterThan(any.length);
    expect(raw).toContain('A');
  });
});

describe('hatching for DXF', () => {
  const inside = ([x, y]: number[]) => x >= -1e-9 && x <= 10 + 1e-9 && y >= -1e-9 && y <= 10 + 1e-9;
  it('fills a face with 45° lines at the given spacing and leaves holes empty', () => {
    const outer = [[0, 0], [10, 0], [10, 10], [0, 10]] as [number, number][];
    const hole = [[3, 3], [7, 3], [7, 7], [3, 7]] as [number, number][];
    const lines = hatchSegments([outer, hole], 2.5);
    expect(lines.length).toBeGreaterThan(5);
    for (const [a, b] of lines) {
      expect(inside(a) && inside(b)).toBe(true);
      expect(Math.abs(b[0] - a[0])).toBeCloseTo(Math.abs(b[1] - a[1]), 6);
      const mid = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
      expect(mid[0] > 3 && mid[0] < 7 && mid[1] > 3 && mid[1] < 7).toBe(false);
    }
  });
});
