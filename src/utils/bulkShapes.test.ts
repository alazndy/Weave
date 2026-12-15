import { describe, expect, it } from 'vitest';
import type { DataTable } from '../types';
import { MAX_BULK, shapesFromTable } from './bulkShapes';
import { fillTokens, rowOf } from './dataTable';

const table = (rows: string[][]): DataTable => ({ id: 't', name: 'T', columns: ['Kod', 'Ad'], rows, keyColumn: 0 });

describe('shapesFromTable', () => {
  it('makes one bound shape per row, in a grid', () => {
    const t = table([['A', 'Alfa'], ['B', 'Beta'], ['C', 'Gama']]);
    const { shapes, skipped } = shapesFromTable(t, 'rect', '{Ad}', { x: 100, y: 200 }, 2);
    expect(skipped).toBe(0);
    expect(shapes).toHaveLength(3);
    expect(shapes[0]).toMatchObject({ templateId: 'shape:rect', x: 100, y: 200, data: { table: 't', key: 'A' } });
    expect(shapes[1].x).toBeGreaterThan(shapes[0].x);
    expect(shapes[1].y).toBe(200);
    expect(shapes[2].x).toBe(100);
    expect(shapes[2].y).toBeGreaterThan(200);
    expect(new Set(shapes.map(s => s.id)).size).toBe(3);
  });
  it('shows the text of its own row', () => {
    const t = table([['A', 'Alfa'], ['B', 'Beta']]);
    const { shapes } = shapesFromTable(t, 'diamond', '{Kod}: {Ad}', { x: 0, y: 0 }, 5);
    expect(shapes.map(s => fillTokens(s.text!, rowOf([t], s)))).toEqual(['A: Alfa', 'B: Beta']);
  });
  it('skips empty and repeated keys, and caps a huge table', () => {
    const r = shapesFromTable(table([['A', '1'], ['', '2'], ['A', '3'], ['B', '4']]), 'rect', '', { x: 0, y: 0 }, 3);
    expect(r.shapes.map(s => s.data!.key)).toEqual(['A', 'B']);
    expect(r.skipped).toBe(2);
    const big = shapesFromTable(table(Array.from({ length: MAX_BULK + 5 }, (_, i) => [`k${i}`, ''])), 'rect', '', { x: 0, y: 0 }, 10);
    expect(big.shapes).toHaveLength(MAX_BULK);
    expect(big.capped).toBe(true);
  });
});
