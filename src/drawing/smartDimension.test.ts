import { describe, it, expect } from 'vitest';
import { kindFor, offsetFor } from './smartDimension';
import type { P2 } from './views';

const a: P2 = [10, 10], b: P2 = [30, 20];

describe('dimension kind from the cursor', () => {
  it('above or below is horizontal, beside is vertical, between is aligned', () => {
    expect(kindFor(a, b, [20, 40])).toBe('horizontal');
    expect(kindFor(a, b, [20, 0])).toBe('horizontal');
    expect(kindFor(a, b, [50, 15])).toBe('vertical');
    expect(kindFor(a, b, [20, 15])).toBe('aligned');
  });
  it('in a corner takes the side the cursor is further out on', () => {
    expect(kindFor(a, b, [60, 22])).toBe('vertical');
    expect(kindFor(a, b, [32, 60])).toBe('horizontal');
  });
  it('never offers a zero length for a flat or upright pair', () => {
    expect(kindFor([10, 10], [30, 10], [50, 10])).toBe('horizontal');
    expect(kindFor([10, 10], [10, 30], [10, 50])).toBe('vertical');
  });
});

describe('offset puts the dimension line under the cursor', () => {
  it('horizontal and vertical', () => {
    expect(offsetFor('horizontal', a, b, [0, 29])).toBe(9);   // line at max y + offset
    expect(offsetFor('vertical', a, b, [4, 0])).toBe(6);      // line at min x - offset
  });
  it('aligned and diameter', () => {
    expect(offsetFor('aligned', [0, 0], [10, 0], [5, 7])).toBeCloseTo(7);
    expect(offsetFor('diameter', [0, 0], [0, 0], [10, -10], 0)).toBeCloseTo(Math.hypot(10, 10));
  });
});
