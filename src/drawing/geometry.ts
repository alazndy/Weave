import { makeProjectedEdges, ProjectionCamera, type AnyShape, type Edge } from 'replicad';
import { removeCovered } from './cleanup';
import { CAMERAS, cross, dot, type P2, type P3, type ViewKind } from './views';

export interface Circle { center: P3; radius: number; axis: P3; full: boolean }
export interface ViewLines { visible: P2[][]; hidden: P2[][]; bounds: [number, number, number, number] }
export interface DrawingGeometry {
  views: Record<ViewKind, ViewLines>;
  circles: Circle[];
  points: P3[];
  min: P3;
  max: P3;
}

const at = (edge: Edge, t: number): P3 => {
  const v = edge.pointAt(t);
  return [v.x, v.y, v.z];
};

function polyline(edge: Edge): P2[] {
  const steps = edge.geomType === 'LINE' ? 1 : 48;
  return Array.from({ length: steps + 1 }, (_, i): P2 => {
    const [x, y] = at(edge, i / steps);
    return [x, y];
  });
}

/** Centre, radius and axis from three points of a circular edge. */
function circleOf(edge: Edge): Circle {
  const [a, b, c] = [at(edge, 0), at(edge, 0.25), at(edge, 0.5)];
  const sub = (p: P3, q: P3): P3 => [p[0] - q[0], p[1] - q[1], p[2] - q[2]];
  const u = sub(b, a), v = sub(c, a), n = cross(u, v);
  const n2 = dot(n, n);
  const s = cross(v, n), t = cross(n, u);
  const center = a.map((x, i) => x + (dot(u, u) * s[i] + dot(v, v) * t[i]) / (2 * n2)) as P3;
  const length = Math.sqrt(n2);
  const end = sub(at(edge, 1), a);
  return {
    center,
    radius: Math.hypot(...sub(a, center)),
    axis: n.map(x => x / length) as P3,
    full: Math.hypot(...end) < 1e-6,
  };
}

export function drawingGeometry(shape: AnyShape): DrawingGeometry {
  const views = {} as DrawingGeometry['views'];
  for (const kind of Object.keys(CAMERAS) as ViewKind[]) {
    const { dir, x } = CAMERAS[kind];
    const edges = makeProjectedEdges(shape, new ProjectionCamera([0, 0, 0], dir, x));
    const visible = edges.visible.map(polyline);
    const hidden = removeCovered(edges.hidden.map(polyline), visible);
    const all = [...visible, ...hidden].flat();
    const us = all.map(p => p[0]), vs = all.map(p => p[1]);
    const min = (list: number[]) => list.reduce((m, n) => Math.min(m, n), Infinity);
    const max = (list: number[]) => list.reduce((m, n) => Math.max(m, n), -Infinity);
    views[kind] = { visible, hidden, bounds: [min(us), min(vs), max(us), max(vs)] };
  }
  const exact = shape.edges;
  const [min, max] = shape.boundingBox.bounds as [P3, P3];
  return {
    views,
    circles: exact.filter(e => e.geomType === 'CIRCLE').map(circleOf),
    points: exact.flatMap(e => [at(e, 0), at(e, 1)]),
    min,
    max,
  };
}
