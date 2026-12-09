import { describe, it, expect } from 'vitest';
import { buildTemplate, projectBounds, portsOnView, viewBasis } from './ports';
import type { ModelPort } from '../types';

// 60 x 40 x 10 plate: x 0..60, y 0..40, z 0..10
const positions = new Float32Array([0, 0, 0, 60, 0, 0, 60, 40, 0, 0, 40, 10]);
const mesh = { positions, size: [60, 40, 10] as [number, number, number] };
const port = (id: string, p: [number, number, number], n: [number, number, number]): ModelPort => ({ id, label: id, p, n });

describe('view basis', () => {
  it('matches the drawing views: front looks along +y with x to the right', () => {
    const { right, up } = viewBasis('front');
    expect(right.map(n => Math.round(n) + 0)).toEqual([1, 0, 0]);
    expect(up.map(n => Math.round(n) + 0)).toEqual([0, 0, 1]);
  });
  it('top has x to the right and y up', () => {
    const { right, up } = viewBasis('top');
    expect(right.map(n => Math.round(n) + 0)).toEqual([1, 0, 0]);
    expect(up.map(n => Math.round(n) + 0)).toEqual([0, 1, 0]);
  });
});

describe('ports on a view', () => {
  it('gives each port its place in percent of the picture, v measured down', () => {
    const bounds = { ...projectBounds(mesh.positions, 'front'), };
    const [low, high] = portsOnView([port('low', [0, 0, 0], [0, -1, 0]), port('high', [60, 0, 10], [0, -1, 0])], 'front', bounds);
    const pad = (bounds.umax - bounds.umin);
    expect(low.x).toBeCloseTo(((0 - bounds.umin) / pad) * 100);
    expect(high.x).toBeGreaterThan(low.x);
    expect(high.y).toBeLessThan(low.y); // higher up on the part = nearer the top of the picture
  });
  it('hides ports that face away from the viewer', () => {
    const bounds = projectBounds(mesh.positions, 'front');
    const [front, back, side] = portsOnView(
      [port('f', [10, 0, 5], [0, -1, 0]), port('b', [10, 40, 5], [0, 1, 0]), port('s', [60, 20, 5], [1, 0, 0])], 'front', bounds);
    expect([front.visible, back.visible, side.visible]).toEqual([true, false, false]);
  });
  it('pads the picture so ports on the edge stay inside', () => {
    const b = projectBounds(mesh.positions, 'front');
    expect(b.umin).toBeLessThan(0);
    expect(b.umax).toBeGreaterThan(60);
  });
});

describe('template from a view', () => {
  it('keeps only visible ports and sizes the part to its real width', () => {
    const bounds = projectBounds(mesh.positions, 'front');
    const t = buildTemplate({
      name: 'Plate', image: 'data:image/png;base64,AA', view: 'front', bounds, pixelScale: 2,
      ports: [port('A', [10, 0, 5], [0, -1, 0]), port('B', [10, 40, 5], [0, 1, 0])],
    });
    expect(t.ports.map(p => p.label)).toEqual(['A']);
    expect(t.physicalWidth).toBeCloseTo(bounds.umax - bounds.umin);
    expect(t.width).toBeCloseTo(t.physicalWidth! * 2);
    expect(t.height / t.width).toBeCloseTo((bounds.vmax - bounds.vmin) / (bounds.umax - bounds.umin));
    expect(t.ports[0]).toMatchObject({ type: 'bidirectional', connectorType: 'generic' });
  });
});
