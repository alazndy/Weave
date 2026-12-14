// @vitest-environment node
import { beforeAll, describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import opencascade from 'replicad-opencascadejs';
import { importSTEP, setOC } from 'replicad';
import { sectionGeometry } from './geometry';
import { cutAxis, modelPoint, nextLetter, placeView, sectionView, steppedCut } from './extraViews';
import { project } from './views';

describe('section maths', () => {
  it('knows the cut axis for a line drawn in each view', () => {
    expect([cutAxis('top', 'horizontal'), cutAxis('top', 'vertical')]).toEqual([1, 0]);
    expect([cutAxis('front', 'horizontal'), cutAxis('front', 'vertical')]).toEqual([2, 0]);
    expect([cutAxis('left', 'horizontal'), cutAxis('left', 'vertical')]).toEqual([2, 1]);
  });
  it('looks along the cut axis', () => expect([0, 1, 2].map(sectionView)).toEqual(['left', 'front', 'top']));
  it('turns a view position back into a model point', () => {
    for (const view of ['front', 'top', 'left'] as const) {
      expect(project(view, modelPoint(view, [3, 7]))).toEqual([3, 7]);
    }
  });
  it('gives unused letters', () => expect(nextLetter(['A', 'C'])).toBe('B'));
  it('places a new view clear of the others and inside the area', () => {
    const area = { x: 0, y: 0, w: 200, h: 100 };
    const taken = [{ x: 0, y: 0, w: 100, h: 100 }];
    const at = placeView(taken, { w: 40, h: 30 }, area);
    expect(at.x - 20).toBeGreaterThanOrEqual(100);
    expect(at.x + 20).toBeLessThanOrEqual(200);
    expect(at.y - 15).toBeGreaterThanOrEqual(0);
  });
});

describe('sectionGeometry', () => {
  let plate: Awaited<ReturnType<typeof importSTEP>>;
  beforeAll(async () => {
    const wasmBinary = readFileSync(createRequire(import.meta.url).resolve('replicad-opencascadejs/wasm'));
    setOC(await opencascade({ wasmBinary }));
    plate = await importSTEP(new Blob([readFileSync('tests/fixtures/plate.step')]));
  }, 60_000);

  it('cuts through the hole: two hatched faces with true corners', () => {
    const s = sectionGeometry(plate, 1, 0);
    expect(s.faces).toHaveLength(2);
    const xs = s.points.map(p => Math.round(p[0]));
    expect([...new Set(xs)].sort((a, b) => a - b)).toEqual([-30, -5, 5, 30]);
    expect(s.lines.bounds.map(Math.round)).toEqual([-30, 0, 30, 10]);
  });
  it('a half section cuts only one side: one hatched face, the other half shows its outside', () => {
    const s = sectionGeometry(plate, 1, 0, true);
    expect(s.faces).toHaveLength(1);
    expect(s.lines.bounds.map(Math.round)).toEqual([-30, 0, 30, 10]);
    const hatchedX = s.faces[0].flat().map(p => Math.round(p[0]));
    expect(Math.min(...hatchedX)).toBeGreaterThanOrEqual(0); // the cut is in the right half; the left half is the outside
  });
  it('is empty when the plane misses the part, and leaves the shape usable', () => {
    expect(sectionGeometry(plate, 1, 500).faces).toEqual([]);
    expect(sectionGeometry(plate, 0, 0).faces.length).toBeGreaterThan(0);
  });
});

describe('stepped section', () => {
  let plate: Awaited<ReturnType<typeof importSTEP>>;
  beforeAll(async () => {
    const wasmBinary = readFileSync(createRequire(import.meta.url).resolve('replicad-opencascadejs/wasm'));
    setOC(await opencascade({ wasmBinary }));
    plate = await importSTEP(new Blob([readFileSync('tests/fixtures/plate.step')]));
  }, 60_000);

  it('steps midway between the picked points, in order along the line', () => {
    expect(steppedCut([[30, 5, 0], [0, -10, 0], [-20, -10, 0]], 1, 0)).toEqual({ at: -10, steps: { along: 0, rest: [[15, 5]] } });
    expect(steppedCut([[0, 0, 0], [20, 0, 0]], 1, 0)).toEqual({ at: 0 });
  });
  it('hatches each depth and draws no edge at the step', () => {
    const { min, max } = bounds();
    const x = (min[0] + max[0]) / 2 + 12; // beside the middle hole
    const [y1, y2] = [min[1] + 5, max[1] - 5];
    const s = sectionGeometry(plate, 1, y1, false, { along: 0, rest: [[x, y2]] });
    expect(s.faces).toHaveLength(2);
    expect(new Set(s.points.map(p => Math.round(p[1])))).toEqual(new Set([Math.round(y1), Math.round(y2)]));
    const step = project('front', [x, 0, 0])[0];
    expect(s.lines.visible.some(line => line.every(([u]) => Math.abs(u - step) < 1e-3))).toBe(false);
  });
  const bounds = () => { const [min, max] = plate.boundingBox.bounds as [number[], number[]]; return { min, max }; };
});
