import { makeBox, makeCompound, makeProjectedEdges, measureVolume, ProjectionCamera, type AnyShape, type Edge, type Shape3D } from 'replicad';
import { removeCovered } from './cleanup';
import { sectionView, type Axis, type Steps } from './extraViews';
import { CAMERAS, cross, dot, project, type P2, type P3, type ViewKind } from './views';

export interface Circle { center: P3; radius: number; axis: P3; full: boolean }
export interface ViewLines { visible: P2[][]; hidden: P2[][]; bounds: [number, number, number, number] }
export interface DrawingGeometry {
  views: Record<ViewKind, ViewLines>;
  circles: Circle[];
  points: P3[];
  min: P3;
  max: P3;
  /** mm³; 0 when the shape is not a closed solid. */
  volume: number;
}

const atPoint = (edge: Edge, t: number): P3 => {
  const v = edge.pointAt(t);
  return [v.x, v.y, v.z];
};

function polyline(edge: Edge): P2[] {
  const steps = edge.geomType === 'LINE' ? 1 : 48;
  return Array.from({ length: steps + 1 }, (_, i): P2 => {
    const [x, y] = atPoint(edge, i / steps);
    return [x, y];
  });
}

/** Centre, radius and axis from three points of a circular edge. */
function circleOf(edge: Edge): Circle {
  const [a, b, c] = [atPoint(edge, 0), atPoint(edge, 0.25), atPoint(edge, 0.5)];
  const sub = (p: P3, q: P3): P3 => [p[0] - q[0], p[1] - q[1], p[2] - q[2]];
  const u = sub(b, a), v = sub(c, a), n = cross(u, v);
  const n2 = dot(n, n);
  const s = cross(v, n), t = cross(n, u);
  const center = a.map((x, i) => x + (dot(u, u) * s[i] + dot(v, v) * t[i]) / (2 * n2)) as P3;
  const length = Math.sqrt(n2);
  const end = sub(atPoint(edge, 1), a);
  return {
    center,
    radius: Math.hypot(...sub(a, center)),
    axis: n.map(x => x / length) as P3,
    full: Math.hypot(...end) < 1e-6,
  };
}

function viewLines(shape: AnyShape, kind: ViewKind, withHidden: boolean): ViewLines {
  const { dir, x } = CAMERAS[kind];
  const edges = makeProjectedEdges(shape, new ProjectionCamera([0, 0, 0], dir, x), withHidden);
  const visible = edges.visible.map(polyline);
  const hidden = removeCovered(edges.hidden.map(polyline), visible);
  let bounds: ViewLines['bounds'] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const [u, v] of [...visible, ...hidden].flat()) {
    bounds = [Math.min(bounds[0], u), Math.min(bounds[1], v), Math.max(bounds[2], u), Math.max(bounds[3], v)];
  }
  return { visible, hidden, bounds };
}

export interface SectionGeometry {
  lines: ViewLines;
  /** Cut faces to hatch: each is a list of closed loops (outline and holes) in view coordinates. */
  faces: P2[][][];
  /** Corners of the cut faces, for dimensions. */
  points: P3[];
}

/** The part behind the plane `model[axis] = at`, seen along that axis. */
export function sectionGeometry(shape: AnyShape, axis: Axis, at: number, half = false, steps?: Steps): SectionGeometry {
  const kind = sectionView(axis);
  const [min, max] = shape.boundingBox.bounds as [P3, P3];
  const empty: SectionGeometry = { lines: { visible: [], hidden: [], bounds: [0, 0, 0, 0] }, faces: [], points: [] };
  if (!steps && (at <= min[axis] + 1e-6 || at >= max[axis] - 1e-6)) return empty;
  // remove the part on the viewer's side of the plane
  const pad = Math.max(...max.map((m, i) => m - min[i])) + 10;
  const low = min.map(n => n - pad) as P3, high = max.map(n => n + pad) as P3;
  if (half) {
    // a half section opens only the right-hand half of the view; the left half stays whole
    const { x } = CAMERAS[kind];
    const across = x.findIndex(n => Math.abs(n) > 0.5);
    const mid = (min[across] + max[across]) / 2;
    if (x[across] > 0) low[across] = mid;
    else high[across] = mid;
  }
  // one box for each depth of the cut; a straight cut has one
  const spans = [[-Infinity, at], ...(steps?.rest ?? [])].map(([from, depth], i, all) => ({ from, to: all[i + 1]?.[0] ?? Infinity, at: depth }));
  let rest = shape.clone() as Shape3D;
  for (const span of spans) {
    const lo = [...low] as P3, hi = [...high] as P3;
    if (CAMERAS[kind].dir[axis] > 0) lo[axis] = span.at;
    else hi[axis] = span.at;
    if (steps) {
      lo[steps.along] = Math.max(lo[steps.along], span.from);
      hi[steps.along] = Math.min(hi[steps.along], span.to);
    }
    if (lo.every((n, i) => n < hi[i] - 1e-6)) rest = rest.cut(makeBox(lo, hi));
  }

  const faces: P2[][][] = [];
  const points: P3[] = [];
  for (const face of rest.faces) {
    if (face.geomType !== 'PLANE' || Math.abs(Math.abs(face.normalAt().toTuple()[axis]) - 1) > 1e-6) continue;
    const center = face.center.toTuple();
    if (!spans.some(c => Math.abs(center[axis] - c.at) <= 1e-6 && (!steps || (center[steps.along] > c.from && center[steps.along] < c.to)))) continue;
    const wires = [face.clone().outerWire(), ...face.clone().innerWires()];
    faces.push(wires.map(wire => loop(wire.edges, axis, points)));
  }
  const lines = viewLines(rest, kind, false);
  if (steps) {
    // ISO 128: the edge where the cut steps is not drawn
    const unit = [0, 0, 0] as P3;
    unit[steps.along] = 1;
    const [du] = project(kind, unit);
    const i = Math.abs(du) > 0.5 ? 0 : 1;
    const marks = spans.slice(1).map(c => project(kind, unit.map(n => n * c.from) as P3)[i]);
    lines.visible = lines.visible.filter(line => !marks.some(m => line.every(p => Math.abs(p[i] - m) < 1e-3)));
  }
  return { lines, faces, points };

  function loop(edges: Edge[], normal: Axis, corners: P3[]): P2[] {
    const pieces = edges.map(edge => {
      const steps = edge.geomType === 'LINE' ? 1 : 48;
      const sampled = Array.from({ length: steps + 1 }, (_, i) => atPoint(edge, i / steps));
      corners.push(sampled[0], sampled[steps]);
      return sampled.map(p => project(sectionView(normal), p));
    });
    // wire edges come in order but not all in the same direction
    const near = (a: P2, b: P2) => Math.hypot(a[0] - b[0], a[1] - b[1]) < 1e-4;
    const out = pieces.shift() ?? [];
    while (pieces.length) {
      const end = out[out.length - 1];
      let i = pieces.findIndex(p => near(p[0], end) || near(p[p.length - 1], end));
      if (i < 0) i = 0;
      const [next] = pieces.splice(i, 1);
      out.push(...(near(next[0], end) ? next : next.reverse()));
    }
    return out;
  }
}

/** Visible lines of the isometric view of parts moved to their places; parts hide each other. */
export function explodedLines(parts: { shape: AnyShape; offset: P3 }[]): P2[][] {
  const moved = parts.map(p => (p.shape as Shape3D).clone().translate(p.offset));
  return viewLines(makeCompound(moved), 'iso', false).visible;
}

export function drawingGeometry(shape: AnyShape): DrawingGeometry {
  const views = {} as DrawingGeometry['views'];
  for (const kind of Object.keys(CAMERAS) as ViewKind[]) {
    views[kind] = viewLines(shape, kind, true);
  }
  const exact = shape.edges;
  const [min, max] = shape.boundingBox.bounds as [P3, P3];
  return {
    views,
    circles: exact.filter(e => e.geomType === 'CIRCLE').map(circleOf),
    points: exact.flatMap(e => [atPoint(e, 0), atPoint(e, 1)]),
    min,
    max,
    volume: (() => { try { return Math.abs(measureVolume(shape as Shape3D)); } catch { return 0; } })(),
  };
}
