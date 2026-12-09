// @vitest-environment node
import { beforeAll, describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import opencascade from 'replicad-opencascadejs';
import { importSTEP, setOC } from 'replicad';
import { project } from './views';
import { removeCovered } from './cleanup';
import { drawingGeometry, explodedLines } from './geometry';

describe('views', () => {
  it('maps model points into each view, v up', () => {
    expect(project('front', [1, 2, 3])).toEqual([1, 3]);
    expect(project('top', [1, 2, 3])).toEqual([1, 2]);
    expect(project('left', [1, 2, 3])).toEqual([-2, 3]);
  });
});

describe('removeCovered', () => {
  const visible: [number, number][][] = [[[0, 0], [10, 0]]];
  it('drops a hidden line lying on a visible one', () =>
    expect(removeCovered([[[2, 0], [8, 0]]], visible)).toEqual([]));
  it('keeps only the uncovered part', () =>
    expect(removeCovered([[[5, 0], [15, 0]]], visible)).toEqual([[[10, 0], [15, 0]]]));
  it('keeps an unrelated line and drops its repeat', () =>
    expect(removeCovered([[[0, 5], [10, 5]], [[10, 5], [0, 5]]], visible)).toEqual([[[0, 5], [10, 5]]]));
});

describe('drawingGeometry', () => {
  beforeAll(async () => {
    const wasmBinary = readFileSync(createRequire(import.meta.url).resolve('replicad-opencascadejs/wasm'));
    setOC(await opencascade({ wasmBinary }));
  }, 60_000);

  it('gives the plate its views, holes and size', async () => {
    const g = drawingGeometry(await importSTEP(new Blob([readFileSync('tests/fixtures/plate.step')])));
    expect(g.views.top.bounds.map(Math.round)).toEqual([-30, -20, 30, 20]);
    expect(g.circles.filter(c => c.full && Math.abs(c.radius - 5) < 1e-6)).toHaveLength(2);
    expect(g.views.front.hidden.length).toBeGreaterThan(0);
    expect(g.min.map(Math.round)).toEqual([-30, -20, 0]);
    expect(g.max.map(Math.round)).toEqual([30, 20, 10]);
  });

  it('draws moved parts together: one behind another is hidden, one beside it is not', async () => {
    const plate = await importSTEP(new Blob([readFileSync('tests/fixtures/plate.step')]));
    const length = (lines: [number, number][][]) => lines.reduce((sum, l) =>
      sum + l.slice(1).reduce((s, p, i) => s + Math.hypot(p[0] - l[i][0], p[1] - l[i][1]), 0), 0);
    const one = length(explodedLines([{ shape: plate, offset: [0, 0, 0] }]));
    const back = -300 / Math.sqrt(3); // straight away from the isometric camera
    const behind = length(explodedLines([{ shape: plate, offset: [0, 0, 0] }, { shape: plate, offset: [back, -back, back] }]));
    const beside = length(explodedLines([{ shape: plate, offset: [0, 0, 0] }, { shape: plate, offset: [200, 200, 0] }]));
    expect(behind).toBeLessThan(one * 1.05);
    expect(beside).toBeCloseTo(one * 2, 0);
  });
});
