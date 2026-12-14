import { describe, it, expect } from 'vitest';
import { nextInRun, startRun } from './series';
import { dimensionLabel, type Dimension } from './dimensions';
import type { DrawingGeometry } from './geometry';
import type { P2, P3 } from './views';

// the front view shows model x and z; paper y points down
const onPaper = ([x, , z]: P3): P2 => [100 + x, 100 - z];
const [p0, p1, p2]: P3[] = [[0, 0, 0], [20, 0, 0], [35, 0, 0]];
const g = { views: {} as DrawingGeometry['views'], min: [0, 0, 0], max: [35, 0, 0], volume: 0, circles: [], points: [p0, p1, p2] } as DrawingGeometry;
const label = (d: object) => dimensionLabel({ id: 'x', view: 'front', ...d } as Dimension, g);
/** Paper y of the dimension line of a horizontal dimension. */
const line = (d: { a: P3; b: P3; offset: number }) => Math.max(onPaper(d.a)[1], onPaper(d.b)[1]) + d.offset;

describe('dimension runs', () => {
  const below: P2 = [110, 112];
  it('chain: each starts where the last ended, on one line', () => {
    const start = startRun('chain', 'front', p0, p1, below, onPaper);
    expect(start.dimensions).toHaveLength(1);
    const { dimension } = nextInRun(start.run, p2, onPaper);
    expect([label(start.dimensions[0]), label(dimension)]).toEqual(['20', '15']);
    expect(line(dimension)).toBeCloseTo(line(start.dimensions[0]));
  });
  it('baseline: each starts at the first point, one row further out', () => {
    const start = startRun('baseline', 'front', p0, p1, below, onPaper);
    const second = nextInRun(start.run, p2, onPaper);
    expect(label(second.dimension)).toBe('35');
    expect(line(second.dimension)).toBeCloseTo(line(start.dimensions[0]) + 7);
    expect(line(nextInRun(second.run, p1, onPaper).dimension)).toBeCloseTo(112 + 14);
    const above = startRun('baseline', 'front', p0, p1, [110, 90], onPaper);
    expect(line(nextInRun(above.run, p2, onPaper).dimension)).toBeCloseTo(90 - 7);
  });
  it('ordinate: a zero and distances from it', () => {
    const start = startRun('ordinate', 'front', p0, p1, below, onPaper);
    expect(start.dimensions.map(label)).toEqual(['0', '20']);
    expect(label(nextInRun(start.run, p2, onPaper).dimension)).toBe('35');
  });
});
