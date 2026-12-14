import { describe, it, expect } from 'vitest';
import { GDT_SYMBOLS, controlFrame, datumMark, nextDatum } from './gdt';

describe('GD&T', () => {
  it('has the 14 symbols of ISO 1101, all different, drawn with absolute commands only', () => {
    const paths = GDT_SYMBOLS.map(s => controlFrame({ symbol: s, datums: '' }, '0.1', [0, 0]).path);
    expect(GDT_SYMBOLS).toHaveLength(14);
    expect(new Set(paths).size).toBe(14);
    for (const d of paths) expect(d).not.toMatch(/[a-y]|NaN/);
  });
  it('gives each value and datum its own cell', () => {
    const frame = controlFrame({ symbol: 'position', diameter: true, datums: 'A B|C' }, '0.05', [10, 20]);
    expect(frame.texts.map(t => t.text)).toEqual(['⌀0.05', 'A', 'B', 'C']);
    expect(frame.texts.every(t => t.x > 17 && t.x < 10 + frame.width)).toBe(true);
    expect(controlFrame({ symbol: 'flatness', datums: '' }, '0.1', [0, 0]).width).toBeLessThan(frame.width);
  });
  it('draws a datum triangle on the edge and a lettered box', () => {
    const mark = datumMark('A', [10, 10], [10, 30]);
    expect(mark.triangle).toMatch(/^M.*Z$/);
    expect(mark.texts).toEqual([{ text: 'A', x: 10, y: expect.any(Number) }]);
  });
  it('takes the next free datum letter', () => expect([nextDatum([]), nextDatum(['A', 'C'])]).toEqual(['A', 'B']));
});
