import type { P2 } from './views';

type Segment = [P2, P2];

/** The part of `s` that segment `by` does not lie on, as 0..2 pieces. */
function subtract([a, b]: Segment, [c, d]: Segment, tol: number): Segment[] {
  const dx = b[0] - a[0], dy = b[1] - a[1];
  const length = Math.hypot(dx, dy);
  if (length < tol) return [];
  const off = (p: P2) => Math.abs(dx * (p[1] - a[1]) - dy * (p[0] - a[0])) / length;
  if (off(c) > tol || off(d) > tol) return [[a, b]];
  const at = (p: P2) => ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / length;
  const from = Math.max(0, Math.min(at(c), at(d)));
  const to = Math.min(length, Math.max(at(c), at(d)));
  if (to - from <= tol) return [[a, b]];
  const point = (t: number): P2 => [a[0] + (dx * t) / length, a[1] + (dy * t) / length];
  const rest: Segment[] = [];
  if (from > tol) rest.push([a, point(from)]);
  if (length - to > tol) rest.push([point(to), b]);
  return rest;
}

/**
 * Hidden lines as drawn on paper: nothing under a visible line, no repeats.
 * shortcut: compares every segment pair, fine for single parts; add a spatial index if a sheet gets slow.
 */
export function removeCovered(hidden: P2[][], visible: P2[][], tol = 0.01): P2[][] {
  const segments = (lines: P2[][]) => lines.flatMap(l => l.slice(1).map((p, i): Segment => [l[i], p]));
  const covers = segments(visible);
  const out: P2[][] = [];
  for (const segment of segments(hidden)) {
    let pieces = [segment];
    for (const cover of covers) {
      pieces = pieces.flatMap(piece => subtract(piece, cover, tol));
      if (pieces.length === 0) break;
    }
    out.push(...pieces);
    covers.push(...pieces);
  }
  return out;
}
