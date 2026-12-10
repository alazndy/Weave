import type { ExplodedLayout, PageDrawing, ProjectModel } from '../types';
import { groupModels } from '../model3d/assemblies';
import type { DrawingGeometry, ViewLines } from './geometry';
import { SCALES, type Area, type DrawingView } from './layout';
import { drawingArea, layoutKey } from './createDrawing';
import { CAMERAS, cross, project, type P3 } from './views';

export interface AssemblyPart { model: ProjectModel; part: string; no: number }

/** The parts of an assembly in parts-list order; equal names share a number. */
export function assemblyParts(models: ProjectModel[], assembly: string): AssemblyPart[] {
  const group = groupModels(models).assemblies.find(a => a.name === assembly);
  return (group?.rows ?? []).flatMap((row, i) => row.models.map(model => ({ model, part: row.part, no: i + 1 })));
}

/** Away from the assembly centre by the part's own distance to it. */
export const autoOffset = (part: DrawingGeometry, whole: DrawingGeometry): P3 =>
  [0, 1, 2].map(i => (part.min[i] + part.max[i] - whole.min[i] - whole.max[i]) / 2 + 0) as P3;

/** The offset after dragging by (dx, dy) paper mm: the part moves in the plane of the view. */
export function moveOffset(offset: P3, dx: number, dy: number, scale: number): P3 {
  const { dir, x } = CAMERAS.iso;
  const up = cross(dir, x);
  return offset.map((n, i) => n + (x[i] * dx - up[i] * dy) / scale) as P3;
}

/** Isometric view bounds of a moved part. */
export function partBounds(part: DrawingGeometry, offset: P3): ViewLines['bounds'] {
  const [a, b, c, d] = part.views.iso.bounds, [u, v] = project('iso', offset);
  return [a + u, b + v, c + u, d + v];
}

/** Where every part goes: the user's offset, or the automatic one. */
export const movedParts = (layout: ExplodedLayout, whole: DrawingGeometry, parts: AssemblyPart[], geometries: DrawingGeometry[]) =>
  parts.map((p, i) => ({
    step: p.model.step,
    offset: Object.hasOwn(layout.offsets, p.model.id) ? layout.offsets[p.model.id] : autoOffset(geometries[i], whole),
  }));

export const balloonAt = (balloons: ExplodedLayout['balloons'], part: string, fallback: [number, number]) =>
  Object.hasOwn(balloons, part) ? balloons[part] : fallback;

/** Assembled view on the left, exploded view on the right, both at one scale. */
export function layoutAssembly(whole: DrawingGeometry, parts: DrawingGeometry[], area: Area) {
  const [a, b, c, d] = whole.views.iso.bounds;
  const centre = [(a + c) / 2, (b + d) / 2];
  const moved = parts.map(p => partBounds(p, autoOffset(p, whole)));
  // symmetric around the assembly centre, which is what the view is placed by
  const half = (axis: 0 | 1) => Math.max((axis ? d - b : c - a) / 2, ...moved.flatMap(m => [Math.abs(m[axis] - centre[axis]), Math.abs(m[axis + 2] - centre[axis])]));
  const scale = SCALES.find(s => (c - a) * s <= area.w * 0.3 && (d - b) * s <= area.h * 0.7
    && 2 * half(0) * s <= area.w * 0.58 && 2 * half(1) * s <= area.h * 0.85) ?? SCALES[SCALES.length - 1];
  const view: DrawingView = { kind: 'iso', x: area.x + area.w * 0.18, y: area.y + area.h * 0.5, hidden: false };
  return { scale, view, x: area.x + area.w * 0.65, y: area.y + area.h * 0.48 };
}

export function createAssemblyDrawing(
  modelId: string, assembly: string, whole: DrawingGeometry, parts: DrawingGeometry[], paper: [number, number], projection: 'first' | 'third',
): PageDrawing {
  const { scale, view, x, y } = layoutAssembly(whole, parts, drawingArea(paper));
  return {
    modelId, scale, views: [view], dimensions: [], laidOutFor: layoutKey(paper, projection),
    exploded: { assembly, x, y, offsets: {}, balloons: {} },
  };
}
