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

/** Segments filed by the grid cells they cross, so only neighbours are compared. */
class Grid {
  private cells = new Map<string, Segment[]>();
  constructor(private size: number, private tol: number) {}

  private *keys([a, b]: Segment) {
    const cell = (n: number) => Math.floor(n / this.size);
    for (let x = cell(Math.min(a[0], b[0]) - this.tol); x <= cell(Math.max(a[0], b[0]) + this.tol); x++) {
      for (let y = cell(Math.min(a[1], b[1]) - this.tol); y <= cell(Math.max(a[1], b[1]) + this.tol); y++) yield `${x} ${y}`;
    }
  }

  add(segment: Segment) {
    for (const key of this.keys(segment)) {
      const list = this.cells.get(key);
      if (list) list.push(segment);
      else this.cells.set(key, [segment]);
    }
  }

  near(segment: Segment): Set<Segment> {
    const found = new Set<Segment>();
    for (const key of this.keys(segment)) for (const other of this.cells.get(key) ?? []) found.add(other);
    return found;
  }
}

/** Hidden lines as drawn on paper: nothing under a visible line, no repeats. */
export function removeCovered(hidden: P2[][], visible: P2[][], tol = 0.01): P2[][] {
  const segments = (lines: P2[][]) => lines.flatMap(l => l.slice(1).map((p, i): Segment => [l[i], p]));
  const covers = segments(visible), under = segments(hidden);
  const extent = [...covers, ...under].reduce((m, [a, b]) => Math.max(m, Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1])), 0);
  // a long line crosses at most 64 cells per axis
  const grid = new Grid(Math.max(extent / 64, tol * 10), tol);
  covers.forEach(c => grid.add(c));
  const out: P2[][] = [];
  for (const segment of under) {
    let pieces = [segment];
    for (const cover of grid.near(segment)) {
      pieces = pieces.flatMap(piece => subtract(piece, cover, tol));
      if (pieces.length === 0) break;
    }
    for (const piece of pieces) {
      out.push(piece);
      grid.add(piece);
    }
  }
  return out;
}
