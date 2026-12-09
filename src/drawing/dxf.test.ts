import { describe, it, expect } from 'vitest';
import { clipToCircle, dxfText, shiftToOrigin, simplify, writeDxf } from './dxf';

describe('writeDxf', () => {
  const dxf = writeDxf([
    { type: 'line', layer: 'VISIBLE', a: [0, 0], b: [60, 0] },
    { type: 'line', layer: 'HIDDEN', a: [0, 0], b: [0, 40] },
    { type: 'text', layer: 'DIM', at: [30, -5], height: 3.5, text: '⌀10', angle: 90 },
  ]);
  const pairs = dxf.trim().split('\n').reduce<[string, string][]>((out, line, i, all) => (i % 2 ? out : [...out, [line.trim(), (all[i + 1] ?? '').trim()]]), []);
  it('is a complete R12 file', () => {
    expect(dxf).toContain('AC1009');
    expect(pairs.slice(-1)[0]).toEqual(['0', 'EOF']);
    for (const name of ['HEADER', 'TABLES', 'ENTITIES']) expect(pairs).toContainEqual(['2', name]);
  });
  it('writes each line with its layer and end points', () => {
    expect(pairs.filter(p => p[0] === '0' && p[1] === 'LINE')).toHaveLength(2);
    expect(pairs).toContainEqual(['11', '60']);
    expect(pairs).toContainEqual(['21', '40']);
  });
  it('declares the layers and dashed line types it uses', () => {
    for (const layer of ['VISIBLE', 'HIDDEN', 'CENTER', 'DIM', 'NOTE']) expect(pairs).toContainEqual(['2', layer]);
    expect(pairs).toContainEqual(['6', 'HIDDEN']);
  });
  it('keeps text as plain ASCII with CAD escape codes', () => {
    expect(dxfText('⌀10 ±0.1 90° 4×M8 ↧5')).toBe('%%c10 %%p0.1 90%%d 4xM8 DP5');
    expect(dxfText('İzdüşüm yöntemi: 1. açı')).toBe('Izdusum yontemi: 1. aci');
    expect(dxf).toContain('%%c10');
    expect([...dxf].every(c => c.charCodeAt(0) < 128)).toBe(true);
  });
});

describe('geometry helpers', () => {
  it('drops points that lie on a straight run', () => {
    expect(simplify([[0, 0], [1, 0], [2, 0], [3, 0], [3, 1]])).toEqual([[0, 0], [3, 0], [3, 1]]);
  });
  it('cuts a polyline to the inside of a circle', () => {
    expect(clipToCircle([[-10, 0], [10, 0]], [0, 0], 4)).toEqual([[[-4, 0], [4, 0]]]);
    expect(clipToCircle([[-10, 9], [10, 9]], [0, 0], 4)).toEqual([]);
  });
});

describe('origin', () => {
  it('moves the drawing so its lower left corner is at 0,0', () => {
    const lines = shiftToOrigin([
      { type: 'line', layer: 'VISIBLE', a: [100, 50], b: [160, 50] },
      { type: 'text', layer: 'DIM', at: [130, 40], height: 3, text: '60', angle: 0 },
    ]);
    expect(lines[0]).toMatchObject({ a: [0, 10], b: [60, 10] });
    expect(lines[1]).toMatchObject({ at: [30, -10] });
  });
});
