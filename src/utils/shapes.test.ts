import { describe, expect, it } from 'vitest';
import { isShapeId, SHAPE_KINDS, shapeKindOf, shapeTemplate } from './shapes';

describe('shapes', () => {
  it('has four ports on the sides of each shape', () => {
    for (const kind of SHAPE_KINDS) {
      const t = shapeTemplate(kind);
      expect(t.id).toBe(`shape:${kind}`);
      expect(t.ports.map(p => [p.id, p.x, p.y])).toEqual([['top', 50, 0], ['right', 100, 50], ['bottom', 50, 100], ['left', 0, 50]]);
    }
  });
  it('knows its ids', () => {
    expect(isShapeId('shape:rect')).toBe(true);
    expect(isShapeId('tpl-camera')).toBe(false);
    expect(shapeKindOf('shape:diamond')).toBe('diamond');
    expect(shapeKindOf('shape:nonsense')).toBeNull();
  });
});
