import type { DrawingGeometry } from './geometry';
import { CAMERAS, dot, project, type P2, type P3, type ViewKind } from './views';

/** Nominal diameter of a metric thread text such as `M8×1.25`, else null. */
export function threadMajor(text: string | undefined): number | null {
  const m = /^\s*M\s*(\d+(?:\.\d+)?)/i.exec(text ?? '');
  return m ? Number(m[1]) : null;
}

/** ISO 6410: the second diameter of a thread is three quarters of a thin circle. */
export const threadArc = ([x, y]: P2, r: number) => `M${x + r} ${y}A${r} ${r} 0 1 1 ${x} ${y - r}`;

/** The two thread lines of the hole through `center`, in a view that sees it from the side (view coordinates). */
export function threadSides(g: DrawingGeometry, view: ViewKind, center: P3, radius: number, major: number): [P2, P2][] {
  const ring = g.circles.find(c => Math.hypot(...c.center.map((n, i) => n - center[i])) < 0.01 && Math.abs(c.radius - radius) < 0.01);
  if (!ring || view === 'iso' || Math.abs(dot(ring.axis, CAMERAS[view].dir)) > 0.001) return [];
  // the other ends of the same hole: equal circles further along its axis
  const along = g.circles.filter(c => {
    const d = c.center.map((n, i) => n - center[i]) as P3;
    return Math.abs(c.radius - radius) < 0.01 && Math.abs(Math.abs(dot(d, ring.axis)) - Math.hypot(...d)) < 0.01;
  }).map(c => c.center);
  const depth = (p: P3) => dot(p, ring.axis);
  const [first, last] = [along.reduce((a, b) => (depth(b) < depth(a) ? b : a)), along.reduce((a, b) => (depth(b) > depth(a) ? b : a))].map(p => project(view, p));
  const length = Math.hypot(last[0] - first[0], last[1] - first[1]);
  if (length < 0.01) return [];
  const n: P2 = [-(last[1] - first[1]) / length * major / 2, (last[0] - first[0]) / length * major / 2];
  return [1, -1].map(s => [[first[0] + s * n[0], first[1] + s * n[1]], [last[0] + s * n[0], last[1] + s * n[1]]]);
}

export type Finish = 'any' | 'machined' | 'raw';

/** The surface finish check mark of ISO 1302 with its lower point on the surface, paper mm. */
export function finishSymbol(kind: Finish, [x, y]: P2): string {
  const short = 3.5, long = 7.5, run = (h: number) => h / Math.sqrt(3);
  const v = `M${x - run(short)} ${y - short}L${x} ${y}L${x + run(long)} ${y - long}`;
  if (kind === 'machined') return `${v}M${x - run(short)} ${y - short}H${x + run(short)}`;
  if (kind === 'raw') return `${v}M${x - 1.1} ${y - 2.3}A1.1 1.1 0 1 0 ${x + 1.1} ${y - 2.3}A1.1 1.1 0 1 0 ${x - 1.1} ${y - 2.3}`;
  return v;
}

/** 45° hatch lines of a face given as closed loops (outline and holes), even-odd. */
export function hatchSegments(loops: P2[][], spacing: number): [P2, P2][] {
  const c = Math.SQRT1_2;
  const turn = ([x, y]: P2): P2 => [(x + y) * c, (y - x) * c]; // by -45°, so the hatch lines become horizontal
  const back = ([x, y]: P2): P2 => [(x - y) * c, (x + y) * c];
  const edges = loops.map(l => l.map(turn)).flatMap(l => l.map((p, i) => [p, l[(i + 1) % l.length]] as const));
  if (edges.length === 0) return [];
  const ys = edges.map(([p]) => p[1]);
  const out: [P2, P2][] = [];
  for (let y = (Math.floor(Math.min(...ys) / spacing) + 0.5) * spacing; y < Math.max(...ys); y += spacing) {
    const xs = edges.filter(([p, q]) => (p[1] > y) !== (q[1] > y))
      .map(([p, q]) => p[0] + ((y - p[1]) / (q[1] - p[1])) * (q[0] - p[0])).sort((a, b) => a - b);
    for (let i = 0; i + 1 < xs.length; i += 2) out.push([back([xs[i], y]), back([xs[i + 1], y])]);
  }
  return out;
}
