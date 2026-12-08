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
export function offsetFor(kind: Dimension['kind'], a: P2, b: P2, m: P2, radius = 0): number {
  if (kind === 'horizontal') return m[1] - Math.max(a[1], b[1]);
  if (kind === 'vertical') return Math.min(a[0], b[0]) - m[0];
  if (kind === 'diameter') return (m[0] - a[0] - (m[1] - a[1])) * Math.SQRT1_2 - radius;
  const length = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
  return ((m[1] - a[1]) * (b[0] - a[0]) - (m[0] - a[0]) * (b[1] - a[1])) / length;
}
