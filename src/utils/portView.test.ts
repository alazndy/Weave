import { describe, expect, it } from 'vitest';
import type { PortDefinition, ProductTemplate } from '../types';
import { baseId, refreshVariant, variantsOf, viewIdOf, viewsOf, viewVariant } from './portView';

const port = (id: string, x: number, extra: Partial<PortDefinition> = {}): PortDefinition => ({ id, label: id, x, y: 10, type: 'input', connectorType: 'generic', ...extra });
const part = (extra: Partial<ProductTemplate> = {}): ProductTemplate => ({
  id: 'cam', name: 'Camera', imageUrl: 'main', width: 200, height: 100, ports: [port('a', 10), port('b', 20), port('c', 50, { portOnly: true })],
  portView: { imageUrl: 'back', width: 200, height: 50, positions: { b: { x: 70, y: 80 }, c: { x: 30, y: 40 } } }, ...extra,
});

describe('port view', () => {
  it('is a part of its own with the ports placed on the port picture', () => {
    const v = viewVariant(part(), 'port')!;
    expect(v).toMatchObject({ id: 'cam#port', variantOf: 'cam', imageUrl: 'back', width: 200, height: 50, name: 'Camera' });
    expect(v.ports.map(p => [p.id, p.x, p.y, p.portOnly])).toEqual([['b', 70, 80, undefined], ['c', 30, 40, undefined]]);
    expect(baseId(v.id)).toBe('cam');
  });
  it('is nothing for a part without one', () => expect(viewVariant(part({ portView: undefined }), 'port')).toBeNull());
  it('is renewed with its part, or dropped when the part loses the view', () => {
    const parts = [part(), viewVariant(part(), 'port')!];
    const renamed = refreshVariant([part({ name: 'Cam 2' }), parts[1]], 'cam');
    expect(renamed[1].name).toBe('Cam 2');
    expect(refreshVariant([part({ portView: undefined }), parts[1]], 'cam')).toHaveLength(1);
    expect(refreshVariant([part()], 'cam')).toHaveLength(1);
  });
});

describe('several views', () => {
  const many = part({ portView: undefined, views: [
    { id: 'port', imageUrl: 'back', width: 200, height: 50, positions: { b: { x: 70, y: 80 } } },
    { id: 'v0123abcd', imageUrl: 'side', width: 100, height: 100, positions: { a: { x: 5, y: 6 }, b: { x: 50, y: 50 } } },
  ] });
  it('gives each its own part, with the ports that lie on it', () => {
    const [back, side] = variantsOf(many);
    expect(back.id).toBe('cam#port');
    expect(side).toMatchObject({ id: 'cam#v0123abcd', variantOf: 'cam', imageUrl: 'side' });
    expect(side.ports.map(p => p.id)).toEqual(['a', 'b']);
    expect(baseId(side.id)).toBe('cam');
    expect(viewIdOf(side.id)).toBe('v0123abcd');
    expect(viewIdOf('cam')).toBe('main');
  });
  it('reads a part saved with one portView as having that view', () => {
    expect(viewsOf(part()).map(v => v.id)).toEqual(['port']);
  });
  it('drops only the variant of a view that is gone', () => {
    const parts = [many, ...variantsOf(many)];
    const left = refreshVariant([{ ...many, views: many.views!.slice(1) }, ...parts.slice(1)], 'cam');
    expect(left.map(t => t.id)).toEqual(['cam', 'cam#v0123abcd']);
  });
});
