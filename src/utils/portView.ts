import type { ProductTemplate } from '../types';

const SUFFIX = '#port';
export const baseId = (id: string) => (id.endsWith(SUFFIX) ? id.slice(0, -SUFFIX.length) : id);

/**
 * The part as it looks on its port view. It is a part of its own (id `<id>#port`), so everything
 * that looks a part up by the id on a sheet (wires, size, BOM by name) works without knowing views.
 */
export function portVariant(base: ProductTemplate): ProductTemplate | null {
  const view = base.portView;
  if (!view) return null;
  return {
    ...base, id: base.id + SUFFIX, variantOf: base.id, portView: undefined,
    imageUrl: view.imageUrl, width: view.width, height: view.height,
    ports: base.ports.filter(p => view.positions[p.id]).map(p => ({ ...p, ...view.positions[p.id], portOnly: undefined })),
  };
}

/** Brings the port variant in `parts` (if there is one) up to date with its part. */
export function refreshVariant(parts: ProductTemplate[], id: string): ProductTemplate[] {
  const variant = portVariant(parts.find(t => t.id === id) ?? ({} as ProductTemplate));
  const at = parts.findIndex(t => t.id === id + SUFFIX);
  if (at < 0) return parts;
  return variant ? parts.map((t, i) => (i === at ? variant : t)) : parts.filter((_, i) => i !== at);
}

/** Ports of the normal view. */
export const mainPorts = <T extends { portOnly?: boolean }>(ports: T[]) => ports.filter(p => !p.portOnly);

/** A drawing taken from a PDF is a vector picture; on a dark sheet its black lines are drawn white. */
export const isVectorPicture = (url: string) => url.startsWith('data:image/svg+xml');
export const DARK_DRAWING = 'invert(1) hue-rotate(180deg)';
