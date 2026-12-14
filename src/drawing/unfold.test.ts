// @vitest-environment node
import { beforeAll, describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import opencascade from 'replicad-opencascadejs';
import { draw, importSTEP, makeCylinder, setOC, type Shape3D } from 'replicad';
import { unfold, type FlatPattern } from './unfold';

const R = 2, T = 2, K = 0.44, BA = (Math.PI / 2) * (R + K * T);
const c = Math.SQRT1_2;
/** L angle: a 30 mm flat, a 90° bend with inner radius 2, a 20 mm flange, 40 mm wide, 2 mm thick. */
const angle = () => draw([0, 0]).lineTo([30, 0])
  .threePointsArcTo([30 + R + T, R + T], [30 + (R + T) * c, R + T - (R + T) * c])
  .lineTo([30 + R + T, R + T + 20]).lineTo([30 + R, R + T + 20]).lineTo([30 + R, R + T])
  .threePointsArcTo([30, T], [30 + R * c, R + T - R * c])
  .lineTo([0, T]).close().sketchOnPlane('XZ').extrude(40) as Shape3D;

const size = (f: FlatPattern) => [f.bounds[2] - f.bounds[0], f.bounds[3] - f.bounds[1]].sort((a, b) => a - b);

beforeAll(async () => {
  const wasmBinary = readFileSync(createRequire(import.meta.url).resolve('replicad-opencascadejs/wasm'));
  setOC(await opencascade({ wasmBinary }));
}, 60_000);

describe('unfold', () => {
  it('flattens one bend: both flats plus the bend allowance', () => {
    const flat = unfold(angle(), K)!;
    expect(flat.thickness).toBeCloseTo(T, 3);
    expect(size(flat)[0]).toBeCloseTo(40, 2);
    expect(size(flat)[1]).toBeCloseTo(30 + 20 + BA, 2);
    expect(flat.bends).toHaveLength(1);
    expect(flat.bends[0]).toMatchObject({ angle: 90, radius: R });
  });
  it('keeps a hole where it belongs on the flange', () => {
    // 6 mm hole through the flange, 10 mm above the end of the bend
    const drill = makeCylinder(3, 10, [28 + R, -20, R + T + 10], [1, 0, 0]);
    const flat = unfold(angle().cut(drill), K)!;
    expect(size(flat)[1]).toBeCloseTo(30 + 20 + BA, 2);
    expect(flat.circles.length).toBeGreaterThan(0);
    expect(flat.circles[0].r).toBeCloseTo(3, 3);
    // its centre is 20 − 10 = 10 mm from the flange end
    const [x, y] = flat.circles[0].c;
    const [x0, y0, x1, y1] = flat.bounds;
    expect(Math.min(x - x0, x1 - x, y - y0, y1 - y)).toBeCloseTo(10, 1);
  });
  it('bends both ends of a U the same way', () => {
    const second = (shape: Shape3D) => unfold(shape, K)!.bends.map(b => b.up);
    // a U: the flange of the L mirrored to the other end of the flat
    const half = draw([15, 0]).lineTo([30, 0])
      .threePointsArcTo([30 + R + T, R + T], [30 + (R + T) * c, R + T - (R + T) * c])
      .lineTo([30 + R + T, R + T + 20]).lineTo([30 + R, R + T + 20]).lineTo([30 + R, R + T])
      .threePointsArcTo([30, T], [30 + R * c, R + T - R * c]).lineTo([15, T]).close().sketchOnPlane('XZ').extrude(40) as Shape3D;
    const u = half.fuse(half.clone().mirror('YZ', [15, 0, 0])).simplify();
    const ups = second(u);
    expect(ups).toHaveLength(2);
    expect(ups[0]).toBe(ups[1]);
    expect(size(unfold(u, K)!)[1]).toBeCloseTo(2 * BA + 2 * 20 + 30, 1);
  });
  it('bends the two ends of a Z opposite ways', () => {
    const z = draw([0, 0]).lineTo([30, 0]).threePointsArcTo([34, 4], [30 + 4 * c, 4 - 4 * c]).lineTo([34, 20])
      .threePointsArcTo([36, 22], [36 - 2 * c, 20 + 2 * c]).lineTo([56, 22]).lineTo([56, 24]).lineTo([36, 24])
      .threePointsArcTo([32, 20], [36 - 4 * c, 20 + 4 * c]).lineTo([32, 4]).threePointsArcTo([30, 2], [30 + 2 * c, 4 - 2 * c])
      .lineTo([0, 2]).close().sketchOnPlane('XZ').extrude(40) as Shape3D;
    const flat = unfold(z, K)!;
    expect(flat.bends.map(b => b.up).sort()).toEqual([false, true]);
    expect(size(flat)[1]).toBeCloseTo(30 + 16 + 20 + 2 * BA, 1);
  });
  it('gives nothing for a part that is not a bent sheet', async () => {
    const plate = await importSTEP(new Blob([readFileSync('tests/fixtures/plate.step')]));
    const flat = unfold(plate as Shape3D, K);
    // a plain plate is its own flat pattern
    expect(flat && size(flat).map(Math.round)).toEqual([40, 60]);
    expect(unfold(makeCylinder(10, 30), K)).toBeNull();
  });
});
