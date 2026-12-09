import type { ModelPort, PortDefinition, ProductTemplate } from '../types';

type V3 = [number, number, number];

// Z is up (CAD convention). Top and bottom lean a hair so the orbit axis stays defined.
export const VIEWS = {
  iso: [1, -1, 1],
  front: [0, -1, 0],
  back: [0, 1, 0],
  left: [-1, 0, 0],
  right: [1, 0, 0],
  top: [0, -1e-4, 1],
  bottom: [0, -1e-4, -1],
} as const;
export type View = keyof typeof VIEWS;

const norm = (v: V3): V3 => { const l = Math.hypot(...v) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/** Toward the viewer, to the right and up on the picture: the same frame a three.js camera with Z up has. */
export function viewBasis(view: View) {
  const toward = norm([...VIEWS[view]] as V3);
  const right = norm(cross([0, 0, 1], toward));
  return { toward, right, up: cross(toward, right) };
}

export interface Bounds { umin: number; umax: number; vmin: number; vmax: number }

/** The part's extent on the picture, with a margin so nothing touches the edge. */
export function projectBounds(positions: ArrayLike<number>, view: View, margin = 0.06): Bounds {
  const { right, up } = viewBasis(view);
  const b = { umin: Infinity, umax: -Infinity, vmin: Infinity, vmax: -Infinity };
  for (let i = 0; i < positions.length; i += 3) {
    const p: V3 = [positions[i], positions[i + 1], positions[i + 2]];
    const u = dot(p, right), v = dot(p, up);
    b.umin = Math.min(b.umin, u); b.umax = Math.max(b.umax, u);
    b.vmin = Math.min(b.vmin, v); b.vmax = Math.max(b.vmax, v);
  }
  const pad = Math.max(b.umax - b.umin, b.vmax - b.vmin) * margin;
  return { umin: b.umin - pad, umax: b.umax + pad, vmin: b.vmin - pad, vmax: b.vmax + pad };
}

/** Each port's place on the picture, in percent from the top left; `visible` when it faces the viewer. */
export function portsOnView(ports: ModelPort[], view: View, bounds: Bounds) {
  const { toward, right, up } = viewBasis(view);
  return ports.map(port => ({
    port,
    x: ((dot(port.p, right) - bounds.umin) / (bounds.umax - bounds.umin)) * 100,
    y: ((bounds.vmax - dot(port.p, up)) / (bounds.vmax - bounds.vmin)) * 100,
    visible: dot(port.n, toward) > 0.1,
  }));
}

/** A library part for one view of a model: its picture, and the ports that face the viewer. */
export function buildTemplate(o: {
  name: string; image: string; view: View; bounds: Bounds; ports: ModelPort[]; pixelScale: number;
}): ProductTemplate {
  const { bounds } = o;
  const physicalWidth = bounds.umax - bounds.umin;
  const width = physicalWidth * o.pixelScale;
  const defs: PortDefinition[] = portsOnView(o.ports, o.view, bounds).filter(p => p.visible).map(p => ({
    id: crypto.randomUUID(), label: p.port.label, x: p.x, y: p.y, type: 'bidirectional', connectorType: 'generic',
  }));
  return {
    id: crypto.randomUUID(), name: o.name, imageUrl: o.image,
    width, height: (width * (bounds.vmax - bounds.vmin)) / physicalWidth, physicalWidth, ports: defs,
  };
}
