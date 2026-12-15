import type { PortDefinition, ProductTemplate } from '../types';

/** Outlines in a 100 x 100 box; the picture is stretched to the size of the instance. */
export const SHAPES = {
  rect: { d: 'M2 2H98V98H2Z', width: 140, height: 80 },
  terminator: { d: 'M25 2H75A23 48 0 0 1 75 98H25A23 48 0 0 1 25 2Z', width: 140, height: 60 },
  diamond: { d: 'M50 2L98 50L50 98L2 50Z', width: 140, height: 100 },
  ellipse: { d: 'M50 2A48 48 0 1 0 50 98A48 48 0 1 0 50 2Z', width: 120, height: 80 },
  parallelogram: { d: 'M20 2H98L80 98H2Z', width: 150, height: 70 },
  hexagon: { d: 'M25 2H75L98 50L75 98H25L2 50Z', width: 140, height: 80 },
  cylinder: { d: 'M2 14A48 12 0 0 1 98 14V86A48 12 0 0 1 2 86Z M2 14A48 12 0 0 0 98 14', width: 100, height: 110 },
  document: { d: 'M2 2H98V80C75 65 60 100 2 82Z', width: 130, height: 90 },
} as const;
export type ShapeKind = keyof typeof SHAPES;
export const SHAPE_KINDS = Object.keys(SHAPES) as ShapeKind[];

export const SHAPE_PREFIX = 'shape:';
export const isShapeId = (id: string) => id.startsWith(SHAPE_PREFIX);
export const shapeKindOf = (id: string): ShapeKind | null => {
  const kind = id.slice(SHAPE_PREFIX.length);
  return isShapeId(id) && kind in SHAPES ? (kind as ShapeKind) : null;
};

const side = (id: string, x: number, y: number): PortDefinition => ({
  id, label: '', x, y, type: 'bidirectional', connectorType: 'generic', direction: id as PortDefinition['direction'],
});

/** A shape is a part without a product behind it: four ports, one on each side. */
export function shapeTemplate(kind: ShapeKind): ProductTemplate {
  const { d, width, height } = SHAPES[kind];
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" preserveAspectRatio="none"><path d="${d}" fill="#fff" stroke="#000" stroke-width="3"/></svg>`;
  return {
    id: SHAPE_PREFIX + kind, name: kind, shape: kind, width, height,
    imageUrl: `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`,
    ports: [side('top', 50, 0), side('right', 100, 50), side('bottom', 50, 100), side('left', 0, 50)],
  };
}
