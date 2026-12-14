import type { Dimension } from './dimensions';
import { kindFor } from './smartDimension';
import type { P2, P3 } from './views';

export type Series = 'chain' | 'baseline' | 'ordinate';
type Part = Pick<Dimension, 'kind' | 'offset' | 'upright'> & { a: P3; b: P3 };

/** A run being made: further points add to it. `line` is the paper y (or x, when upright) of the first dimension line. */
export interface Run { series: Series; frame: string; upright: boolean; line: number; outward: 1 | -1; first: P3; last: P3; count: number }

const ROW = 7;
type OnPaper = (p: P3) => P2;

function part(run: Run, a: P3, b: P3, line: number, onPaper: OnPaper): Part {
  const [p, q] = [onPaper(a), onPaper(b)];
  if (run.series === 'ordinate') {
    return { kind: 'ordinate', a, b, offset: run.upright ? p[0] - line : line - p[1], ...(run.upright && { upright: true }) };
  }
  return run.upright
    ? { kind: 'vertical', a, b, offset: Math.min(p[0], q[0]) - line }
    : { kind: 'horizontal', a, b, offset: line - Math.max(p[1], q[1]) };
}

/** The first dimensions of a run between `a` and `b`, with its line at the cursor `m` (paper mm). */
export function startRun(series: Series, frame: string, a: P3, b: P3, m: P2, onPaper: OnPaper): { run: Run; dimensions: Part[] } {
  const [p, q] = [onPaper(a), onPaper(b)];
  let kind = kindFor(p, q, m);
  if (kind === 'aligned') kind = Math.abs(q[0] - p[0]) >= Math.abs(q[1] - p[1]) ? 'horizontal' : 'vertical';
  const upright = kind === 'vertical';
  const i = upright ? 0 : 1;
  const run: Run = { series, frame, upright, line: m[i], outward: m[i] >= (p[i] + q[i]) / 2 ? 1 : -1, first: a, last: b, count: 1 };
  const zero = series === 'ordinate' ? [part(run, a, a, run.line, onPaper)] : [];
  return { run, dimensions: [...zero, part(run, a, b, run.line, onPaper)] };
}

export function nextInRun(run: Run, point: P3, onPaper: OnPaper): { run: Run; dimension: Part } {
  const from = run.series === 'chain' ? run.last : run.first;
  const line = run.series === 'baseline' ? run.line + run.outward * ROW * run.count : run.line;
  return { run: { ...run, last: point, count: run.count + 1 }, dimension: part(run, from, point, line, onPaper) };
}
