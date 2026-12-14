import { measureArea, measureLength, type Edge, type Face, type Shape3D } from 'replicad';
import { cross, dot, type P2, type P3 } from './views';

export interface Bend { a: P2; b: P2; angle: number; radius: number; up: boolean }
/** A sheet part laid flat, in mm: outline and hole curves, bend centre lines. */
export interface FlatPattern { thickness: number; outline: P2[][]; circles: { c: P2; r: number }[]; bends: Bend[]; bounds: [number, number, number, number] }

const add = (a: P3, b: P3, s = 1): P3 => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s];
const sub = (a: P3, b: P3) => add(a, b, -1);
const unit = (a: P3): P3 => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

type Place = (p: P3) => P2;
interface Surface { face: Face; flat: boolean; edges: { key: string; edge: Edge; points: P3[] }[] }

const sample = (edge: Edge) => {
  const steps = edge.geomType === 'LINE' ? 1 : Math.max(48, Math.ceil(measureLength(edge) / 0.5));
  return Array.from({ length: steps + 1 }, (_, i) => edge.pointAt(i / steps).toTuple() as P3);
};
// replicad's normals are not of unit length on curved faces
const normalOn = (face: Face, p: P3) => unit(face.normalAt(p).toTuple() as P3);
const round = (p: P3) => p.map(n => Math.round(n * 1000) + 0).join(',');
// the same edge seen from two faces has the same middle and the same ends, in either order
const edgeKey = (points: P3[], middle: P3) => [round(middle), ...[round(points[0]), round(points[points.length - 1])].sort()].join('|');

function surfaces(shape: Shape3D): Surface[] {
  return shape.faces.filter(f => f.geomType === 'PLANE' || f.geomType === 'CYLINDRE').map(face => ({
    face, flat: face.geomType === 'PLANE',
    edges: face.edges.map(edge => { const points = sample(edge); return { key: edgeKey(points, edge.pointAt(0.5).toTuple() as P3), edge, points }; }),
  }));
}

/** Axis direction, a point on the axis, radius, and whether the outward normal points at the axis. */
function cylinder(face: Face) {
  const [p, q] = [0.2, 0.8].map(u => face.pointOnSurface(u, 0.5).toTuple() as P3);
  const [m, n] = [normalOn(face, p), normalOn(face, q)];
  const axis = unit(cross(m, n));
  const chord = sub(p, q), turn = sub(m, n);
  const inner = dot(chord, turn) < 0;
  const radius = Math.hypot(...add(chord, axis, -dot(chord, axis))) / Math.hypot(...turn);
  return { axis, radius, inner, centre: add(p, m, inner ? radius : -radius) };
}

/**
 * Lays a bent sheet flat: flat faces joined by cylindrical bends. `k` places the neutral line
 * (bend allowance = angle × (inner radius + k × thickness)). Null when the part is not such a sheet.
 */
export function unfold(shape: Shape3D, k: number): FlatPattern | null {
  const all = surfaces(shape);
  const flats = all.filter(s => s.flat);
  if (flats.length === 0) return null;
  const areas = new Map(flats.map(s => [s, measureArea(s.face)]));
  const base = flats.reduce((a, b) => (areas.get(b)! > areas.get(a)! ? b : a));
  const normal = normalOn(base.face, base.face.center.toTuple() as P3);
  const origin = base.face.center.toTuple() as P3;
  // thickness: the nearest face looking the other way, behind the base face
  const thickness = Math.min(...flats.map(s => {
    const c = s.face.center.toTuple() as P3;
    const depth = -dot(sub(c, origin), normal);
    return dot(normalOn(s.face, c), normal) < -0.999999 && depth > 1e-6 ? depth : Infinity;
  }));
  // a sheet is much thinner than it is wide; a solid block or rod is not one
  const [min, max] = base.face.boundingBox.bounds as [P3, P3];
  if (!Number.isFinite(thickness) || thickness > sub(max, min).sort((a, b) => b - a)[1] / 2) return null;

  const x = unit(cross(Math.abs(normal[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0], normal));
  const y = cross(normal, x);
  const byEdge = new Map<string, Surface[]>();
  for (const s of all) for (const e of s.edges) byEdge.set(e.key, [...(byEdge.get(e.key) ?? []), s]);
  /** Neighbours that continue the skin smoothly; the cut edges of a sheet meet it at a right angle. */
  const smooth = (s: Surface) => s.edges.flatMap(e => (byEdge.get(e.key) ?? [])
    .filter(o => o !== s && dot(normalOn(s.face, e.edge.pointAt(0.5).toTuple() as P3), normalOn(o.face, e.edge.pointAt(0.5).toTuple() as P3)) > 0.999)
    .map(o => ({ to: o, edge: e })));

  const placed = new Map<Surface, Place>([[base, p => [dot(sub(p, origin), x), dot(sub(p, origin), y)]]]);
  const bends: Bend[] = [];
  const queue: Surface[] = [base];
  while (queue.length) {
    const from = queue.shift()!;
    const place = placed.get(from)!;
    for (const { to, edge } of smooth(from)) {
      if (placed.has(to)) continue;
      if (to.flat) {
        // two flat faces in one plane: a split face, laid with the same transform
        if (!from.flat) continue;
        placed.set(to, place);
        queue.push(to);
        continue;
      }
      if (!from.flat) continue; // a cylinder is left through the flat face after it
      const bend = cylinder(to.face);
      const start = edge.points[0];
      const along = bend.axis;
      const next = smooth(to).find(n => n.to.flat && n.to !== from);
      // direction in the parent plane, square to the bend, leading away from the parent
      const n0 = normalOn(from.face, start);
      let out = unit(cross(n0, along));
      if (dot(sub(from.face.center.toTuple() as P3, start), out) > 0) out = [-out[0], -out[1], -out[2]];
      const origin2 = place(start);
      const towards = (v: P3): P2 => { const q = place(add(start, v)); return [q[0] - origin2[0], q[1] - origin2[1]]; };
      const [a2, m2] = [towards(along), towards(out)];
      const neutral = (bend.inner ? bend.radius : bend.radius - thickness) + k * thickness;
      const flatAt = (s: number, run: number): P2 => [origin2[0] + a2[0] * s + m2[0] * run, origin2[1] + a2[1] * s + m2[1] * run];
      const angleTo = (p: P3) => Math.acos(Math.max(-1, Math.min(1, dot(n0, normalOn(to.face, p)))));
      placed.set(to, p => flatAt(dot(sub(p, start), along), angleTo(p) * neutral));
      if (!next) continue; // a lip that ends in the bend: only the arc itself
      const exit = next.edge.points[0];
      const n1 = normalOn(next.to.face, exit);
      const theta = Math.acos(Math.max(-1, Math.min(1, dot(n0, n1))));
      let onward = unit(cross(n1, along));
      if (dot(sub(next.to.face.center.toTuple() as P3, exit), onward) < 0) onward = [-onward[0], -onward[1], -onward[2]];
      placed.set(next.to, p => flatAt(dot(sub(p, start), along), theta * neutral + dot(sub(p, exit), onward)));
      queue.push(next.to);

      const span = to.edges.flatMap(e => e.points).map(p => dot(sub(p, start), along));
      const middle = theta * neutral / 2;
      bends.push({
        a: flatAt(Math.min(...span), middle), b: flatAt(Math.max(...span), middle),
        angle: Math.round(theta * 1800 / Math.PI) / 10,
        radius: Math.round((bend.inner ? bend.radius : bend.radius - thickness) * 1000) / 1000,
        up: bend.inner,
      });
    }
  }

  // an edge between two laid faces is a fold, not a cut
  const uses = new Map<string, number>();
  for (const s of placed.keys()) for (const e of s.edges) uses.set(e.key, (uses.get(e.key) ?? 0) + 1);
  // full circles stay circles: a cutting machine follows them exactly
  const outline: P2[][] = [], circles: FlatPattern['circles'] = [];
  for (const [surface, place] of placed) {
    for (const e of surface.edges) {
      if (uses.get(e.key) !== 1) continue;
      const line = e.points.map(place);
      const closed = e.edge.geomType === 'CIRCLE' && Math.hypot(...sub(e.points[0], e.points[e.points.length - 1])) < 1e-6;
      if (!surface.flat || !closed) { outline.push(line); continue; }
      const ring = line.slice(1);
      const c: P2 = [ring.reduce((n, p) => n + p[0], 0) / ring.length, ring.reduce((n, p) => n + p[1], 0) / ring.length];
      circles.push({ c, r: Math.hypot(ring[0][0] - c[0], ring[0][1] - c[1]) });
    }
  }
  const points = [...outline.flat(), ...circles.flatMap(({ c, r }): P2[] => [[c[0] - r, c[1] - r], [c[0] + r, c[1] + r]])];
  if (outline.length === 0 && circles.length === 0) return null;
  const bounds: FlatPattern['bounds'] = [Math.min(...points.map(p => p[0])), Math.min(...points.map(p => p[1])), Math.max(...points.map(p => p[0])), Math.max(...points.map(p => p[1]))];
  return { thickness: Math.round(thickness * 1000) / 1000, outline, circles, bends, bounds };
}
