import type { PageDrawing, PaperSize, Orientation } from '../types';
import { autoDimensions } from './dimensions';
import type { DrawingGeometry } from './geometry';
import { chooseLayout, type Area } from './layout';

const PAPER: Record<PaperSize, [number, number]> = { A3: [420, 297], A4: [297, 210], A6: [148, 105] };

export const paperMm = (size: PaperSize, orientation: Orientation): [number, number] => {
  const [w, h] = PAPER[size];
  return orientation === 'portrait' ? [h, w] : [w, h];
};

/** The sheet inside the frame, above the title block. */
export const drawingArea = ([w, h]: [number, number]): Area => ({ x: 12, y: 10, w: w - 24, h: h * 0.82 - 10 });

export function createDrawing(
  modelId: string, g: DrawingGeometry, paper: [number, number], projection: 'first' | 'third',
): PageDrawing {
  return { modelId, ...chooseLayout(g, drawingArea(paper), projection), dimensions: autoDimensions(g) };
}
