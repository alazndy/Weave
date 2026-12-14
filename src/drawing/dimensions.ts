import { fitDeviations } from './fits';
import type { DrawingGeometry } from './geometry';
import { CAMERAS, dot, project, type P2, type P3, type ViewKind } from './views';

export interface Dimension {
  id: string;
  view: ViewKind;
  /** Letter of the section or detail it is drawn on; unset on a standard view. */
  on?: string;
  kind: 'horizontal' | 'vertical' | 'aligned' | 'diameter' | 'radius' | 'distance' | 'angle' | 'ordinate';
  /** Anchors in model coordinates; a diameter uses `a` as the circle centre. */
  a: P3;
  b?: P3;
  radius?: number;
  /** `distance`: a point of the second edge (the first is a-b). `angle`: the second edge is c-d. */
  c?: P3;
  d?: P3;
  /** `angle`: which way along each edge the measured angle opens. */
  side?: [1 | -1, 1 | -1];
  /** Typed over the measured value. A detached dimension is still reported, whatever is typed. */
  text?: string;
  prefix?: string;
  suffix?: string;
  /** Limit deviations in mm, signed (upper ≥ lower). */
  tol?: { upper: number; lower: number };
  /** Diameter only: a thread such as `M8×1.25` written instead of `⌀`, and a hole depth. */
  thread?: string;
  depth?: number;
  /** ISO 286 class such as `H7`, printed after the size; its deviations follow the measured value. */
  fit?: string;
  /** A slanted edge read as a chamfer: `2×45°`. */
  chamfer?: boolean;
  /** Ordinate only: measures the vertical distance from the zero point `a`. */
  upright?: boolean;
  /** An overall size: follows the part's extent along this axis. */
  overall?: 0 | 1 | 2;
  /** Prefix with the number of equal circles in this view. */
  counted?: boolean;
  /** Distance of the dimension line or text from its anchors, paper mm. */
  offset: number;
}

const TOL = 0.01;
const near = (p: P3, q: P3) => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]) < TOL;
const format = (n: number) => String(Number(n.toFixed(2)));

/** Full circles seen face-on in a view, one per position (a through hole has two). */
export function viewCircles(g: DrawingGeometry, view: ViewKind) {
  const seen: [number, number, number][] = [];
  return g.circles.filter(c => {
    if (!c.full || Math.abs(dot(c.axis, CAMERAS[view].dir)) < 0.999) return false;
    const [u, v] = project(view, c.center);
    if (seen.some(([su, sv, r]) => Math.hypot(su - u, sv - v) < TOL && Math.abs(r - c.radius) < TOL)) return false;
    seen.push([u, v, c.radius]);
    return true;
  });
}

/** Rounded corners and other part circles seen face-on, one per position. */
export function viewArcs(g: DrawingGeometry, view: ViewKind) {
  const seen: string[] = [];
  return g.circles.filter(c => {
    if (c.full || Math.abs(dot(c.axis, CAMERAS[view].dir)) < 0.999) return false;
    const key = [...project(view, c.center), c.radius].map(n => n.toFixed(2)).join(' ');
    return seen.includes(key) ? false : !!seen.push(key);
  });
}

/** Centre lines of holes and cylinders seen from the side: one line through each pair of equal circles. */
export function axisLines(g: DrawingGeometry, view: ViewKind): [P2, P2][] {
  const { dir } = CAMERAS[view];
  const side = g.circles.filter(c => c.full && Math.abs(dot(c.axis, dir)) < 0.001);
  const lines: [P2, P2][] = [];
  side.forEach((a, i) => {
    for (const b of side.slice(i + 1)) {
      const d: P3 = [b.center[0] - a.center[0], b.center[1] - a.center[1], b.center[2] - a.center[2]];
      const length = Math.hypot(...d);
      if (Math.abs(a.radius - b.radius) > TOL || length < TOL || Math.abs(dot(d, a.axis)) / length < 0.999) continue;
      const line: [P2, P2] = [project(view, a.center), project(view, b.center)];
      if (!lines.some(l => JSON.stringify(l) === JSON.stringify(line))) lines.push(line);
    }
  });
  return lines;
}

/** The anchor points a dimension is drawn from, or null when the model no longer has them. */
export function anchors(d: Dimension, g: DrawingGeometry): { a: P3; b?: P3; c?: P3; d?: P3; radius?: number } | null {
  if (d.overall !== undefined) return { a: g.min, b: g.max };
  const exists = (p: P3) => g.points.some(q => near(p, q)) || g.circles.some(c => near(p, c.center));
  if (d.kind === 'diameter' || d.kind === 'radius') {
    const circle = g.circles.find(c => near(c.center, d.a) && Math.abs(c.radius - (d.radius ?? 0)) < TOL);
    return circle ? { a: circle.center, radius: circle.radius } : null;
  }
  const needed = d.kind === 'angle' ? [d.a, d.b, d.c, d.d] : d.kind === 'distance' ? [d.a, d.b, d.c] : [d.a, d.b];
  return needed.every(p => p && exists(p)) ? { a: d.a, b: d.b, c: d.c, d: d.d } : null;
}

/** What dimensions anchor to: the model, or on a section the corners of its cut faces. */
export const dimensionGeometry = (g: DrawingGeometry, section?: { points: P3[] }): DrawingGeometry =>
  section ? { ...g, points: section.points, circles: [] } : g;

/** Limit deviations as printed: `±0.1`, or an upper and a lower value to stack. */
export function toleranceText(tol: Dimension['tol']): { symmetric: string } | { upper: string; lower: string } | null {
  if (!tol) return null;
  const value = (n: number) => String(Number(n.toFixed(4))); // fits are given to the micron and half micron
  const sign = (n: number) => (n > 0 ? '+' : '') + value(n);
  return Math.abs(tol.upper + tol.lower) < 1e-9 && tol.upper > 0
    ? { symmetric: `±${value(tol.upper)}` }
    : { upper: sign(tol.upper), lower: sign(tol.lower) };
}

/** The printed text, computed from model coordinates; null means detached. */
export function dimensionLabel(d: Dimension, g: DrawingGeometry): string | null {
  const at = anchors(d, g);
  if (!at) return null;
  const measured = measure(d, g, at);
  if (d.text) return d.text;
  const depth = d.kind === 'diameter' && d.depth ? ` ↧${format(d.depth)}` : '';
  const thread = d.thread && d.kind === 'diameter' ? (measured.match(/^\d+× /)?.[0] ?? '') + d.thread : null;
  const sized = thread ?? (d.fit && takesFit(d) ? `${measured} ${d.fit}` : measured);
  return `${d.prefix ?? ''}${sized}${depth}${d.suffix ?? ''}`;
}

/** A fit belongs to a length or a diameter, not to an angle, a radius, a chamfer or a thread. */
export const takesFit = (d: Dimension) => d.kind !== 'angle' && d.kind !== 'radius' && d.kind !== 'ordinate' && !d.chamfer && !d.thread;

/** The deviations to print: the typed ones, else those of the fit class. */
export function dimensionTolerance(d: Dimension, g: DrawingGeometry): Dimension['tol'] {
  if (d.tol || !d.fit || !takesFit(d)) return d.tol;
  const at = anchors(d, g);
  return at ? fitDeviations(size(d, at), d.fit) ?? undefined : undefined;
}

type Anchors = NonNullable<ReturnType<typeof anchors>>;

/** The measured millimetres of a length or diameter. */
function size(d: Dimension, at: Anchors): number {
  if (d.kind === 'diameter' || d.kind === 'radius') return at.radius! * (d.kind === 'diameter' ? 2 : 1);
  const [au, av] = project(d.view, at.a), [bu, bv] = project(d.view, at.b!);
  if (d.kind === 'distance') {
    const [cu, cv] = project(d.view, at.c!);
    return Math.abs((bu - au) * (cv - av) - (bv - av) * (cu - au)) / Math.hypot(bu - au, bv - av);
  }
  const du = Math.abs(bu - au), dv = Math.abs(bv - av);
  if (d.kind === 'ordinate') return d.upright ? dv : du;
  return d.kind === 'horizontal' ? du : d.kind === 'vertical' ? dv : Math.hypot(du, dv);
}

function measure(d: Dimension, g: DrawingGeometry, at: Anchors): string {
  if (d.kind === 'diameter') {
    const count = d.counted ? viewCircles(g, d.view).filter(c => Math.abs(c.radius - at.radius!) < TOL).length : 1;
    return `${count > 1 ? `${count}× ` : ''}⌀${format(size(d, at))}`;
  }
  if (d.kind === 'radius') return `R${format(size(d, at))}`;
  if (d.kind === 'angle') {
    const [au, av] = project(d.view, at.a), [bu, bv] = project(d.view, at.b!);
    const [cu, cv] = project(d.view, at.c!), [eu, ev] = project(d.view, at.d!);
    const [s, t] = d.side ?? [1, 1];
    const cos = s * t * ((bu - au) * (eu - cu) + (bv - av) * (ev - cv)) / (Math.hypot(bu - au, bv - av) * Math.hypot(eu - cu, ev - cv));
    return `${format(Math.acos(Math.max(-1, Math.min(1, cos))) * 180 / Math.PI)}°`;
  }
  if (d.chamfer) {
    const [au, av] = project(d.view, at.a), [bu, bv] = project(d.view, at.b!);
    const [short, long] = [Math.abs(bu - au), Math.abs(bv - av)].sort((x, y) => x - y);
    return `${format(long)}×${format(Math.atan2(short, long) * 180 / Math.PI)}°`;
  }
  return format(size(d, at));
}

/** Overall width, height and depth once each, then one diameter per hole size and view. */
export function autoDimensions(g: DrawingGeometry): Dimension[] {
  const overall = (view: ViewKind, kind: 'horizontal' | 'vertical', axis: 0 | 1 | 2): Dimension =>
    ({ id: crypto.randomUUID(), view, kind, overall: axis, a: g.min, b: g.max, offset: 9 });
  const out = [overall('front', 'horizontal', 0), overall('front', 'vertical', 2), overall('top', 'vertical', 1)];
  for (const view of ['top', 'front', 'left'] as const) {
    const sizes: number[] = [];
    for (const circle of viewCircles(g, view)) {
      if (sizes.some(r => Math.abs(r - circle.radius) < TOL)) continue;
      sizes.push(circle.radius);
      out.push({ id: crypto.randomUUID(), view, kind: 'diameter', a: circle.center, radius: circle.radius, counted: true, offset: 8 });
    }
  }
  return out;
}
