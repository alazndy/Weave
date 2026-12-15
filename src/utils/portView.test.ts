import { describe, expect, it } from 'vitest';
import type { PortDefinition, ProductTemplate } from '../types';
import { baseId, portVariant, refreshVariant } from './portView';

const port = (id: string, x: number, extra: Partial<PortDefinition> = {}): PortDefinition => ({ id, label: id, x, y: 10, type: 'input', connectorType: 'generic', ...extra });
const part = (extra: Partial<ProductTemplate> = {}): ProductTemplate => ({
  id: 'cam', name: 'Camera', imageUrl: 'main', width: 200, height: 100, ports: [port('a', 10), port('b', 20), port('c', 50, { portOnly: true })],
  portView: { imageUrl: 'back', width: 200, height: 50, positions: { b: { x: 70, y: 80 }, c: { x: 30, y: 40 } } }, ...extra,
});

describe('port view', () => {
  it('is a part of its own with the ports placed on the port picture', () => {
    const v = portVariant(part())!;
    expect(v).toMatchObject({ id: 'cam#port', variantOf: 'cam', imageUrl: 'back', width: 200, height: 50, name: 'Camera' });
    expect(v.ports.map(p => [p.id, p.x, p.y, p.portOnly])).toEqual([['b', 70, 80, undefined], ['c', 30, 40, undefined]]);
    expect(baseId(v.id)).toBe('cam');
  });
  it('is nothing for a part without one', () => expect(portVariant(part({ portView: undefined }))).toBeNull());
  it('is renewed with its part, or dropped when the part loses the view', () => {
    const parts = [part(), portVariant(part())!];
    const renamed = refreshVariant([part({ name: 'Cam 2' }), parts[1]], 'cam');
    expect(renamed[1].name).toBe('Cam 2');
    expect(refreshVariant([part({ portView: undefined }), parts[1]], 'cam')).toHaveLength(1);
    expect(refreshVariant([part()], 'cam')).toHaveLength(1);
  });
});
