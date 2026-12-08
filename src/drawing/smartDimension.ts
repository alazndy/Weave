import type { P2 } from './views';
import type { Dimension } from './dimensions';

type Linear = 'horizontal' | 'vertical' | 'aligned';

/** What the user means by holding the cursor at `m` after picking `a` and `b` (paper mm). */
export function kindFor(a: P2, b: P2, m: P2): Linear {
  if (Math.abs(a[1] - b[1]) < 0.01) return 'horizontal';
  if (Math.abs(a[0] - b[0]) < 0.01) return 'vertical';
  const out = [0, 1].map(i => Math.max(Math.min(a[i], b[i]) - m[i], m[i] - Math.max(a[i], b[i]), 0));
  if (out[0] === 0 && out[1] === 0) return 'aligned';
  return out[0] > out[1] ? 'vertical' : 'horizontal';
}

/** The stored offset that draws the dimension line (or diameter leader) at `m`. */
export function offsetFor(kind: Dimension['kind'], a: P2, b: P2, m: P2, radius = 0, along: P2 = [Math.SQRT1_2, -Math.SQRT1_2]): number {
  if (kind === 'horizontal') return m[1] - Math.max(a[1], b[1]);
  if (kind === 'vertical') return Math.min(a[0], b[0]) - m[0];
  if (kind === 'diameter') return (m[0] - a[0]) * along[0] + (m[1] - a[1]) * along[1] - radius;
  const length = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
  return ((m[1] - a[1]) * (b[0] - a[0]) - (m[0] - a[0]) * (b[1] - a[1])) / length;
}

const cross2 = (a: P2, b: P2) => a[0] * b[1] - a[1] * b[0];
const minus = (a: P2, b: P2): P2 => [a[0] - b[0], a[1] - b[1]];

/** Where the lines ab and cd meet, or null when they are parallel. */
export function angleAt(a: P2, b: P2, c: P2, d: P2): P2 | null {
  const u = minus(b, a), v = minus(d, c);
  const det = cross2(u, v);
  if (Math.abs(det) < 1e-3 * Math.hypot(...u) * Math.hypot(...v)) return null;
  const t = cross2(minus(c, a), v) / det;
  return [a[0] + u[0] * t + 0, a[1] + u[1] * t + 0];
}

/** Which of the four angles between directions `u` and `v` holds `m` (seen from where they meet). */
export function angleSide(u: P2, v: P2, m: P2): [1 | -1, 1 | -1] {
  const det = cross2(u, v);
  return [cross2(m, v) / det < 0 ? -1 : 1, cross2(u, m) / det < 0 ? -1 : 1];
}

/** The point of line ab closest to `p`. */
export function foot(p: P2, a: P2, b: P2): P2 {
  const u = minus(b, a), w = minus(p, a);
  const t = (u[0] * w[0] + u[1] * w[1]) / (u[0] * u[0] + u[1] * u[1] || 1);
  return [a[0] + u[0] * t, a[1] + u[1] * t];
}

/** Unit direction from an arc's centre to the middle of the arc as drawn. */
export function towardsArc([cu, cv]: P2, lines: P2[][]): P2 {
  const line = lines.reduce((a, b) => (b.length > a.length ? b : a), lines[0]);
  const [u, v] = line[Math.floor(line.length / 2)];
  const length = Math.hypot(u - cu, v - cv) || 1;
  return [(u - cu) / length, (v - cv) / length];
}
