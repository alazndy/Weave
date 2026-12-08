import type { DrawingGeometry } from './geometry';
import type { ViewKind } from './views';

export const SCALES = [10, 5, 2, 1, 0.5, 0.2, 0.1, 0.05, 0.02, 0.01];
export interface DrawingView { kind: ViewKind; x: number; y: number; hidden: boolean }
export interface Area { x: number; y: number; w: number; h: number }

const MARGIN = 14; // room for dimensions around the whole group, paper mm
const GAP = 26;    // between views

export const scaleLabel = (scale: number) => scale >= 1 ? `${scale}:1` : `1:${Math.round(1 / scale)}`;

/** A 2×2 grid: front with the left side view beside it and the top view above or below; isometric in the corner. */
export function chooseLayout(g: DrawingGeometry, area: Area, projection: 'first' | 'third') {
  const size = (kind: ViewKind) => {
    const [a, b, c, d] = g.views[kind].bounds;
    return { w: c - a, h: d - b };
  };
  const columns = [Math.max(size('front').w, size('top').w), Math.max(size('left').w, size('iso').w)];
  const rows = [Math.max(size('front').h, size('left').h), Math.max(size('top').h, size('iso').h)];
  const spare = 2 * MARGIN + GAP;
  const fits = (s: number) =>
    (columns[0] + columns[1]) * s + spare <= area.w && (rows[0] + rows[1]) * s + spare <= area.h;
  const scale = SCALES.find(fits) ?? SCALES[SCALES.length - 1];

  const widths = columns.map(c => c * scale), heights = rows.map(r => r * scale);
  const left = area.x + (area.w - widths[0] - widths[1] - GAP) / 2;
  const top = area.y + (area.h - heights[0] - heights[1] - GAP) / 2;
  const third = projection === 'third';
  // Third angle mirrors the grid: front sits bottom right.
  const x = (column: 0 | 1) => {
    const first = third ? 1 : 0;
    return column === first ? left + widths[column] / 2 : left + widths[1 - column] + GAP + widths[column] / 2;
  };
  const y = (row: 0 | 1) => {
    const first = third ? 1 : 0;
    return row === first ? top + heights[row] / 2 : top + heights[1 - row] + GAP + heights[row] / 2;
  };
  const views: DrawingView[] = [
    { kind: 'front', x: x(0), y: y(0), hidden: true },
    { kind: 'left', x: x(1), y: y(0), hidden: true },
    { kind: 'top', x: x(0), y: y(1), hidden: true },
    { kind: 'iso', x: x(1), y: y(1), hidden: false },
  ];
  return { scale, views };
}
