import { describe, it, expect } from 'vitest';
import { massKg, MATERIALS } from './materials';
import { isPageDrawing } from './isPageDrawing';

describe('mass', () => {
  it('turns volume in mm³ and density in g/cm³ into kilograms', () => {
    expect(massKg(60 * 40 * 10, 7.85)).toBeCloseTo(0.1884);
    expect(massKg(0, 7.85)).toBe(0);
  });
  it('lists common materials with a density', () => {
    expect(MATERIALS.find(m => m.id === 'aluminium')?.density).toBeCloseTo(2.7);
    expect(MATERIALS.every(m => m.density > 0)).toBe(true);
  });
});

describe('callouts in saved files', () => {
  const draw = (callouts: unknown, material?: unknown) => ({ modelId: 'm', scale: 1, views: [], dimensions: [], callouts, material });
  it('need text and a position; a leader tip must be two numbers', () => {
    expect(isPageDrawing(draw([{ id: 'a', text: 'R2 fillet', x: 10, y: 20 }]))).toBe(true);
    expect(isPageDrawing(draw([{ id: 'a', text: '1x45°', x: 10, y: 20, tip: [5, 6] }]))).toBe(true);
    expect(isPageDrawing(draw([{ id: 'a', text: 'x', x: 10, y: 20, tip: [5] }]))).toBe(false);
    expect(isPageDrawing(draw([{ id: 'a', x: 10, y: 20 }]))).toBe(false);
    expect(isPageDrawing(draw('nope'))).toBe(false);
  });
  it('accepts a material only with a positive density', () => {
    expect(isPageDrawing(draw([], { id: 'steel', density: 7.85 }))).toBe(true);
    expect(isPageDrawing(draw([], { id: 'steel', density: -1 }))).toBe(false);
  });
});
