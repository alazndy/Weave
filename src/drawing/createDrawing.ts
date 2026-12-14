import type { PageDrawing, PaperSize, Orientation } from '../types';
import { autoDimensions } from './dimensions';
import type { DrawingGeometry } from './geometry';
import { chooseLayout, type Area } from './layout';
import { placeView, sectionView, type Detail, type Section } from './extraViews';
import type { ViewKind } from './views';
import { layoutAssembly } from './exploded';

const PAPER: Record<PaperSize, [number, number]> = { A3: [420, 297], A4: [297, 210], A6: [148, 105] };

export const paperMm = (size: PaperSize, orientation: Orientation): [number, number] => {
  const [w, h] = PAPER[size];
  return orientation === 'portrait' ? [h, w] : [w, h];
};

/** The sheet inside the frame, above the title block. */
export const drawingArea = ([w, h]: [number, number]): Area => ({ x: 12, y: 10, w: w - 24, h: h * 0.82 - 10 });

/** Paper size of a view's content, from the whole-part view it is cut or enlarged from. */
const sizeOf = (g: DrawingGeometry, kind: ViewKind, scale: number) => {
  const [a, b, c, d] = g.views[kind].bounds;
  return { w: (c - a) * scale, h: (d - b) * scale };
};
const extraSize = (drawing: PageDrawing, g: DrawingGeometry, extra: Section | Detail) =>
  'axis' in extra ? sizeOf(g, sectionView(extra.axis), drawing.scale) : { w: 2 * extra.radius * extra.scale, h: 2 * extra.radius * extra.scale };

/** A free spot on the sheet for one more section or detail. */
export function placeExtra(drawing: PageDrawing, g: DrawingGeometry, paper: [number, number], extra: Section | Detail) {
  return placeBox(drawing, g, paper, extraSize(drawing, g, extra));
}

/** A free spot for a box of `size` paper mm among the views already there. */
export function placeBox(drawing: PageDrawing, g: DrawingGeometry, paper: [number, number], size: { w: number; h: number }) {
  const box = (x: number, y: number, s: { w: number; h: number }) => ({ x: x - s.w / 2, y: y - s.h / 2, ...s });
  const taken = [
    ...drawing.views.map(v => box(v.x, v.y, sizeOf(g, v.kind, drawing.scale))),
    ...[...(drawing.sections ?? []), ...(drawing.details ?? [])].map(e => box(e.x, e.y, extraSize(drawing, g, e))),
  ];
  return placeView(taken, size, drawingArea(paper));
}

export const layoutKey = ([w, h]: [number, number], projection: 'first' | 'third') => `${w}x${h} ${projection}`;

/** New scale and view positions for this paper and projection; per-view settings are kept. */
export function relayout(
  drawing: PageDrawing, g: DrawingGeometry, paper: [number, number], projection: 'first' | 'third', parts: DrawingGeometry[] = [],
): PageDrawing {
  if (drawing.exploded) {
    const { scale, view, x, y } = layoutAssembly(g, parts, drawingArea(paper));
    return {
      ...drawing, scale, views: [{ ...view, hidden: drawing.views[0]?.hidden ?? false }],
      exploded: { ...drawing.exploded, x, y, balloons: {} }, laidOutFor: layoutKey(paper, projection),
    };
  }
  const { scale, views } = chooseLayout(g, drawingArea(paper), projection);
  let next: PageDrawing = {
    ...drawing,
    sections: [],
    details: [],
    scale,
    views: views.map(v => ({ ...v, hidden: drawing.views.find(old => old.kind === v.kind)?.hidden ?? v.hidden })),
    laidOutFor: layoutKey(paper, projection),
  };
  for (const s of drawing.sections ?? []) next = { ...next, sections: [...next.sections!, { ...s, ...placeExtra(next, g, paper, s) }] };
  for (const d of drawing.details ?? []) next = { ...next, details: [...next.details!, { ...d, ...placeExtra(next, g, paper, d) }] };
  return next;
}

export function createDrawing(
  modelId: string, g: DrawingGeometry, paper: [number, number], projection: 'first' | 'third',
): PageDrawing {
  return {
    modelId, ...chooseLayout(g, drawingArea(paper), projection),
    dimensions: autoDimensions(g), laidOutFor: layoutKey(paper, projection),
  };
}
