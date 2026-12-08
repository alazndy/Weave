// @vitest-environment node
import { beforeAll, describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import opencascade from 'replicad-opencascadejs';
import { importSTEP, setOC } from 'replicad';
import { project } from './views';
import { removeCovered } from './cleanup';
import { drawingGeometry } from './geometry';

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
});
