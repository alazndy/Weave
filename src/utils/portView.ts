import type { PartView, ProductTemplate } from '../types';

const SUFFIX = /#(?:port|v[0-9a-f]{8})$/;
export const baseId = (id: string) => id.replace(SUFFIX, '');
/** `main` for the part itself, else the id of the view a sheet part shows. */
export const viewIdOf = (id: string) => id.match(/#(port|v[0-9a-f]{8})$/)?.[1] ?? 'main';
export const newViewId = () => 'v' + crypto.randomUUID().replace(/-/g, '').slice(0, 8);

/** All other pictures of a part, also those of a part saved with its one `portView`. */
export function viewsOf(part: ProductTemplate): PartView[] {
  const old = part.portView && !part.views?.some(v => v.id === 'port') ? [{ id: 'port', ...part.portView }] : [];
  return [...old, ...(part.views ?? [])];
}

/** The name to show: its own, else `port` for the first one and "view N" for the others. */
export function viewLabel(t: (key: string, options?: Record<string, unknown>) => string, view: PartView, index: number): string {
  return view.name?.trim() || (view.id === 'port' ? t('portView.port') : t('portView.numbered', { n: index + 2 }));
}

/**
 * The part as it looks on one of its views. It is a part of its own (id `<id>#<view id>`), so everything
 * that looks a part up by the id on a sheet (wires, size, BOM by name) works without knowing views.
 */
export function viewVariant(base: ProductTemplate, viewId: string): ProductTemplate | null {
  const view = viewsOf(base).find(v => v.id === viewId);
  if (!view) return null;
  return {
    ...base, id: `${base.id}#${view.id}`, variantOf: base.id, views: undefined, portView: undefined,
    imageUrl: view.imageUrl, width: view.width, height: view.height,
    ports: base.ports.filter(p => view.positions[p.id]).map(p => ({ ...p, ...view.positions[p.id], portOnly: undefined })),
  };
}

/** Every view of a part as a part of its own. */
export const variantsOf = (base: ProductTemplate) => viewsOf(base).flatMap(v => viewVariant(base, v.id) ?? []);

/** Brings the variants in `parts` up to date with their part; a variant of a view that is gone is dropped. */
export function refreshVariant(parts: ProductTemplate[], id: string): ProductTemplate[] {
  const base = parts.find(t => t.id === id);
  return parts.flatMap(t => {
    if (t.id === id || baseId(t.id) !== id) return [t];
    const next = base && viewVariant(base, viewIdOf(t.id));
    return next ? [next] : [];
  });
}

/** Ports of the normal view. */
export const mainPorts = <T extends { portOnly?: boolean }>(ports: T[]) => ports.filter(p => !p.portOnly);

/** A drawing taken from a PDF is a vector picture; on a dark sheet its black lines are drawn white. */
export const isVectorPicture = (url: string) => url.startsWith('data:image/svg+xml');
export const DARK_DRAWING = 'invert(1) hue-rotate(180deg)';
