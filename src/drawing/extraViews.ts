import { CAMERAS, cross, dot, type P2, type P3, type ViewKind } from './views';
import type { Area } from './layout';

export type FlatView = Exclude<ViewKind, 'iso'>;
export type Axis = 0 | 1 | 2;

/** Where a stepped cut moves on: from `from` (measured along `along`) the plane is at the second number. */
export interface Steps { along: Axis; rest: [from: number, at: number][] }
/** A cutting line drawn in `parent`; the cut plane is `model[axis] = at`. */
export interface Section { letter: string; parent: FlatView; axis: Axis; at: number; x: number; y: number; half?: boolean; steps?: Steps }
/** A circle in `view` shown larger. `center` is in model coordinates, `radius` in model mm. */
export interface Detail { letter: string; view: FlatView; center: P3; radius: number; scale: number; x: number; y: number }

const axisOf = (v: P3) => v.findIndex(n => Math.abs(n) > 0.5) as Axis;

export function cutAxis(parent: FlatView, line: 'horizontal' | 'vertical'): Axis {
  const { dir, x } = CAMERAS[parent];
  return axisOf(line === 'horizontal' ? cross(dir, x) : x);
}

/** A cut through all `points`, stepping midway between neighbours along the cutting line. */
export function steppedCut(points: P3[], axis: Axis, along: Axis): { at: number; steps?: Steps } {
  const sorted = [...points].sort((a, b) => a[along] - b[along]);
  const rest: Steps['rest'] = [];
  let at = sorted[0][axis];
  sorted.slice(1).forEach((p, i) => {
    if (Math.abs(p[axis] - at) < 1e-6) return;
    rest.push([(sorted[i][along] + p[along]) / 2, p[axis]]);
    at = p[axis];
  });
  return { at: sorted[0][axis], ...(rest.length && { steps: { along, rest } }) };
}

/** The standard view that looks along a model axis. */
export const sectionView = (axis: number): FlatView => (['left', 'front', 'top'] as const)[axis];

/** A point of a flat view (view mm) as a model point on the plane through the origin. */
export function modelPoint(view: FlatView, [u, v]: P2): P3 {
  const { dir, x } = CAMERAS[view];
  const up = cross(dir, x);
  return [0, 1, 2].map(i => u * x[i] + v * up[i] + 0) as P3;
}

/** The side of the section's parent (view coordinates) the viewer's arrows point to. */
export function arrowDirection(section: Section): P2 {
  const { dir } = CAMERAS[sectionView(section.axis)];
  const { x, dir: parentDir } = CAMERAS[section.parent];
  const away: P3 = [-dir[0], -dir[1], -dir[2]];
  return [dot(away, x) + 0, dot(away, cross(parentDir, x)) + 0];
}

export const nextLetter = (used: string[]) =>
  'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('').find(l => !used.includes(l)) ?? 'Z';

/** The centre for a new view: the first spot that overlaps nothing, else the least crowded one. */
export function placeView(taken: Area[], size: { w: number; h: number }, area: Area) {
  const step = 5, gap = 10;
  let best = { x: area.x + size.w / 2, y: area.y + size.h / 2 }, bestOverlap = Infinity;
  for (let top = area.y + gap / 2; top + size.h <= area.y + area.h; top += step) {
    for (let left = area.x + gap / 2; left + size.w <= area.x + area.w; left += step) {
      const overlap = taken.reduce((sum, t) =>
        sum + Math.max(0, Math.min(left + size.w + gap, t.x + t.w) - Math.max(left - gap, t.x))
          * Math.max(0, Math.min(top + size.h + gap, t.y + t.h) - Math.max(top - gap, t.y)), 0);
      if (overlap < bestOverlap) {
        bestOverlap = overlap;
        best = { x: left + size.w / 2, y: top + size.h / 2 };
        if (overlap === 0) return best;
      }
    }
  }
  return best;
}
