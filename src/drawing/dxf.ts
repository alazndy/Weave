import { hatchSegments } from './annotations';
import type { P2 } from './views';

export type Layer = 'VISIBLE' | 'HIDDEN' | 'CENTER' | 'DIM' | 'NOTE' | 'HATCH' | 'BEND';
export type DxfEntity =
  | { type: 'line'; layer: Layer; a: P2; b: P2 }
  | { type: 'circle'; layer: Layer; c: P2; r: number }
  | { type: 'text'; layer: Layer; at: P2; height: number; text: string; angle: number; align?: 'center' | 'right' };

/** Turkish letters by code point → plain ASCII (ç ğ ı ö ş ü and their capitals). */
const TURKISH: Record<number, string> = {
  231: 'c', 199: 'C', 287: 'g', 286: 'G', 305: 'i', 304: 'I', 246: 'o', 214: 'O', 351: 's', 350: 'S', 252: 'u', 220: 'U',
};

/** R12 text has no Unicode: CAD escape codes for the symbols drawings use, ASCII for the rest. */
export function dxfText(text: string): string {
  return text
    .replace(/⌀/g, '%%c').replace(/±/g, '%%p').replace(/°/g, '%%d')
    .replace(/×/g, 'x').replace(/↧/g, 'DP')
    .replace(/[^\x00-\x7f]/g, c => TURKISH[c.charCodeAt(0)] ?? c)
    .replace(/[^\x20-\x7e]/g, '?');
}

const num = (n: number) => String(Number(n.toFixed(4)));

/** An R12 (AC1009) file: it opens in every CAD and laser tool. Units are millimetres. */
export function writeDxf(entities: DxfEntity[]): string {
  const out: (string | number)[] = [];
  const g = (code: number, value: string | number) => out.push(code, value);
  g(0, 'SECTION'); g(2, 'HEADER'); g(9, '$ACADVER'); g(1, 'AC1009'); g(0, 'ENDSEC');

  g(0, 'SECTION'); g(2, 'TABLES');
  g(0, 'TABLE'); g(2, 'LTYPE'); g(70, 3);
  const ltype = (name: string, desc: string, pattern: number[]) => {
    g(0, 'LTYPE'); g(2, name); g(70, 0); g(3, desc); g(72, 65); g(73, pattern.length);
    g(40, num(pattern.reduce((s, n) => s + Math.abs(n), 0)));
    pattern.forEach(n => g(49, num(n)));
  };
  ltype('CONTINUOUS', 'Solid line', []);
  ltype('HIDDEN', 'Hidden', [2.5, -1.2]);
  ltype('CENTER', 'Center', [5, -1, 1, -1]);
  g(0, 'ENDTAB');
  const layers: [Layer, number, string][] = [['VISIBLE', 7, 'CONTINUOUS'], ['HIDDEN', 1, 'HIDDEN'], ['CENTER', 3, 'CENTER'], ['DIM', 4, 'CONTINUOUS'], ['NOTE', 2, 'CONTINUOUS'], ['HATCH', 8, 'CONTINUOUS'], ['BEND', 5, 'CENTER']];
  g(0, 'TABLE'); g(2, 'LAYER'); g(70, layers.length);
  for (const [name, color, type] of layers) { g(0, 'LAYER'); g(2, name); g(70, 0); g(62, color); g(6, type); }
  g(0, 'ENDTAB');
  g(0, 'ENDSEC');

  g(0, 'SECTION'); g(2, 'ENTITIES');
  for (const e of entities) {
    if (e.type === 'line') {
      g(0, 'LINE'); g(8, e.layer);
      g(10, num(e.a[0])); g(20, num(e.a[1])); g(30, 0);
      g(11, num(e.b[0])); g(21, num(e.b[1])); g(31, 0);
    } else if (e.type === 'circle') {
      g(0, 'CIRCLE'); g(8, e.layer);
      g(10, num(e.c[0])); g(20, num(e.c[1])); g(30, 0); g(40, num(e.r));
    } else {
      g(0, 'TEXT'); g(8, e.layer);
      g(10, num(e.at[0])); g(20, num(e.at[1])); g(30, 0);
      g(40, num(e.height)); g(1, dxfText(e.text));
      if (e.angle) g(50, num(e.angle));
      if (e.align) { g(72, e.align === 'center' ? 1 : 2); g(11, num(e.at[0])); g(21, num(e.at[1])); g(31, 0); }
    }
  }
  g(0, 'ENDSEC'); g(0, 'EOF');
  return out.join('\n') + '\n';
}

/** Removes points that lie on the straight line between their neighbours. */
export function simplify(points: P2[], tol = 1e-3): P2[] {
  const out: P2[] = [];
  for (const p of points) {
    while (out.length >= 2) {
      const [a, b] = out.slice(-2);
      const cross = (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]);
      const along = (b[0] - a[0]) * (p[0] - b[0]) + (b[1] - a[1]) * (p[1] - b[1]);
      if (Math.abs(cross) / (Math.hypot(p[0] - a[0], p[1] - a[1]) || 1) < tol && along >= 0) out.pop();
      else break;
    }
    out.push(p);
  }
  return out;
}

/** The parts of a polyline inside a circle (a detail view shows only its circle). */
export function clipToCircle(points: P2[], c: P2, r: number): P2[][] {
  const pieces: P2[][] = [];
  let current: P2[] = [];
  const flush = () => { if (current.length > 1) pieces.push(current); current = []; };
  for (let i = 1; i < points.length; i++) {
    const [a, b] = [points[i - 1], points[i]];
    const d: P2 = [b[0] - a[0], b[1] - a[1]], f: P2 = [a[0] - c[0], a[1] - c[1]];
    const A = d[0] * d[0] + d[1] * d[1], B = 2 * (f[0] * d[0] + f[1] * d[1]), C = f[0] * f[0] + f[1] * f[1] - r * r;
    const disc = B * B - 4 * A * C;
    if (A === 0 || disc < 0) { flush(); continue; }
    const root = Math.sqrt(disc);
    const t0 = Math.max(0, (-B - root) / (2 * A)), t1 = Math.min(1, (-B + root) / (2 * A));
    if (t0 >= t1) { flush(); continue; }
    const at = (t: number): P2 => [a[0] + d[0] * t, a[1] + d[1] * t];
    if (t0 > 0) flush();
    if (current.length === 0) current.push(at(t0));
    current.push(at(t1));
    if (t1 < 1) flush();
  }
  flush();
  return pieces;
}

/** Moves everything so the lowest and leftmost point is at 0,0. */
export function shiftToOrigin(entities: DxfEntity[]): DxfEntity[] {
  // the part's own lines set the corner: a note far away on the sheet must not push the part off 0,0
  const points = entities.flatMap(e => (e.type === 'line' ? [e.a, e.b] : []));
  if (points.length === 0) return entities;
  const dx = Math.min(...points.map(p => p[0])), dy = Math.min(...points.map(p => p[1]));
  const move = ([x, y]: P2): P2 => [x - dx, y - dy];
  return entities.map(e => (e.type === 'line' ? { ...e, a: move(e.a), b: move(e.b) } : e.type === 'circle' ? { ...e, c: move(e.c) } : { ...e, at: move(e.at) }));
}

const DASHED: Record<string, Layer> = { '2.5 1.2': 'HIDDEN', '5 1 1 1': 'CENTER', '7 1.5 1 1.5': 'CENTER' };

/** Reads the drawn sheet (an SVG in paper mm) into DXF entities at true size: paper mm ÷ scale, y up. */
export function svgToEntities(svg: SVGSVGElement, scale: number, paperHeight: number): DxfEntity[] {
  const entities: DxfEntity[] = [];
  const to = ([x, y]: P2): P2 => [x / scale, (paperHeight - y) / scale];
  const circleOf = (el: Element): { c: P2; r: number } | null => {
    const clip = el.closest('[clip-path]')?.getAttribute('clip-path')?.match(/#([^)"']+)/)?.[1];
    const ring = clip ? svg.ownerDocument.getElementById(clip)?.querySelector('circle') : null;
    return ring ? { c: [Number(ring.getAttribute('cx')), Number(ring.getAttribute('cy'))], r: Number(ring.getAttribute('r')) } : null;
  };

  svg.querySelectorAll<SVGGeometryElement>('path, circle, text').forEach(el => {
    if (el.closest('.no-print, defs, clipPath, pattern')) return;
    const layerOf = (): Layer => DASHED[el.getAttribute('stroke-dasharray') ?? ''] ?? (el.closest('[data-dimension]') ? 'DIM' : 'VISIBLE');
    if (el instanceof SVGTextElement) {
      const text = el.textContent?.trim();
      if (!text) return;
      const turn = el.getAttribute('transform')?.match(/rotate\(([-\d.]+)/)?.[1];
      const anchor = el.getAttribute('text-anchor');
      const height = Number(el.getAttribute('font-size') ?? 3.5) / scale;
      const angle = -Number(turn ?? 0);
      const at = to([Number(el.getAttribute('x')), Number(el.getAttribute('y'))]);
      entities.push({
        type: 'text', layer: el.closest('[data-dimension]') ? 'DIM' : 'NOTE', at, height, text, angle,
        align: anchor === 'middle' ? 'center' : anchor === 'end' ? 'right' : undefined,
      });
      return;
    }
    if (el.hasAttribute('data-hatch')) {
      // a pattern fill has no lines of its own: draw them, 2.5 mm apart as on the sheet
      const ring = circleOf(el);
      const loops = (el.getAttribute('d') ?? '').split(/(?=M)/).filter(Boolean).map(piece => {
        const loop = document.createElementNS('http://www.w3.org/2000/svg', 'path');
        loop.setAttribute('d', piece);
        const total = loop.getTotalLength();
        const steps = Math.max(8, Math.ceil(total / 0.25));
        return simplify(Array.from({ length: steps }, (_, i): P2 => { const p = loop.getPointAtLength((total * i) / steps); return [p.x, p.y]; }));
      });
      for (const line of hatchSegments(loops, 2.5)) {
        for (const run of ring ? clipToCircle(line, ring.c, ring.r) : [line]) entities.push({ type: 'line', layer: 'HATCH', a: to(run[0]), b: to(run[1]) });
      }
      return;
    }
    const stroke = el.getAttribute('stroke'), fill = el.getAttribute('fill') ?? '';
    if (stroke === 'transparent' || fill.startsWith('url(')) return;
    if (el instanceof SVGCircleElement && stroke === null) return;
    const length = el.getTotalLength();
    if (!(length > 0)) return;
    // one sub-path at a time: a path may hold several separate pieces
    const d = el.getAttribute('d');
    const pieces = el instanceof SVGPathElement && d ? d.split(/(?=M)/).filter(Boolean) : [null];
    for (const piece of pieces) {
      const probe = piece ? (() => { const p = document.createElementNS('http://www.w3.org/2000/svg', 'path'); p.setAttribute('d', piece); return p; })() : el;
      const total = probe.getTotalLength();
      const steps = Math.max(1, Math.ceil(total / 0.25));
      const sampled = simplify(Array.from({ length: steps + 1 }, (_, i): P2 => {
        const p = probe.getPointAtLength((total * i) / steps);
        return [p.x, p.y];
      }));
      const ring = circleOf(el);
      for (const run of ring ? clipToCircle(sampled, ring.c, ring.r) : [sampled]) {
        run.slice(1).forEach((p, i) => entities.push({ type: 'line', layer: layerOf(), a: to(run[i]), b: to(p) }));
      }
    }
  });
  return entities.length ? shiftToOrigin(entities) : entities;
}
