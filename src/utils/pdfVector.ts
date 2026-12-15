/**
 * A PDF page as objects that can be picked and deleted one by one.
 * pdf.js draws the page onto `Recorder`, which stands in for a canvas and keeps every path instead of pixels.
 */
import type { PDFPageProxy } from 'pdfjs-dist';
import { baseToFrame, frameSize, type Rect, type Rot } from './pdfRecipe';

export type Box = [number, number, number, number];
export interface VObject {
  d?: string;
  fill?: string; stroke?: string; width?: number; dash?: number[]; evenOdd?: boolean; alpha?: number;
  image?: { href: string; matrix: number[]; width: number; height: number };
  /** Index into the document's clips. */
  clip?: number;
  box: Box;
  /** Index of the text run the object is a letter of. */
  text?: number;
}
/** Page units are PDF points, y down, without any rotation by the user. */
export interface Clip { d: string; box: Box; evenOdd?: boolean; parent?: number }
export interface VectorDoc { width: number; height: number; objects: VObject[]; clips?: Clip[] }
export interface View {
  /** Objects that make each other picture instead of the normal one: `views[0]` is part 1, and so on. */
  views?: number[][];
  ports?: PortMark[]; removed: Set<number>; rot: Rot; crop: Rect | null }

type Matrix = [number, number, number, number, number, number];
type Point = [number, number];
const multiply = (m: Matrix, [a, b, c, d, e, f]: Matrix): Matrix => [
  m[0] * a + m[2] * b, m[1] * a + m[3] * b, m[0] * c + m[2] * d, m[1] * c + m[3] * d,
  m[0] * e + m[2] * f + m[4], m[1] * e + m[3] * f + m[5],
];
const n = (v: number) => Number(v.toFixed(2));
const boxOf = (points: Point[]): Box => [
  Math.min(...points.map(p => p[0])), Math.min(...points.map(p => p[1])),
  Math.max(...points.map(p => p[0])), Math.max(...points.map(p => p[1])),
];
/** Only colours we wrote ourselves or that are plain: the result goes into an SVG. */
const colour = (value: unknown) => typeof value === 'string' && /^(#[0-9a-f]{3,8}|rgba?\([\d.,\s%]+\))$/i.test(value) ? value : '#808080';

interface State { m: Matrix; lineWidth: number; strokeStyle: unknown; fillStyle: unknown; globalAlpha: number; dash: number[]; clip?: number }
interface Sub { d: string; points: Point[] }

/** The part of CanvasRenderingContext2D that pdf.js draws with. */
export class Recorder {
  readonly objects: VObject[] = [];
  readonly clips: Clip[] = [];
  readonly canvas: { width: number; height: number };
  private state: State = { m: [1, 0, 0, 1, 0, 0], lineWidth: 1, strokeStyle: '#000000', fillStyle: '#000000', globalAlpha: 1, dash: [] };
  private stack: State[] = [];
  private path: Sub[] = [];

  constructor(width: number, height: number) { this.canvas = { width, height }; }

  get lineWidth() { return this.state.lineWidth; }
  set lineWidth(v: number) { this.state.lineWidth = v; }
  get strokeStyle() { return this.state.strokeStyle; }
  set strokeStyle(v: unknown) { this.state.strokeStyle = v; }
  get fillStyle() { return this.state.fillStyle; }
  set fillStyle(v: unknown) { this.state.fillStyle = v; }
  get globalAlpha() { return this.state.globalAlpha; }
  set globalAlpha(v: number) { this.state.globalAlpha = v; }

  save() { this.stack.push({ ...this.state }); }
  restore() { this.state = this.stack.pop() ?? this.state; }
  transform(a: number, b: number, c: number, d: number, e: number, f: number) { this.state.m = multiply(this.state.m, [a, b, c, d, e, f]); }
  translate(x: number, y: number) { this.transform(1, 0, 0, 1, x, y); }
  scale(x: number, y: number) { this.transform(x, 0, 0, y, 0, 0); }
  rotate(t: number) { this.transform(Math.cos(t), Math.sin(t), -Math.sin(t), Math.cos(t), 0, 0); }
  setTransform(a: number | DOMMatrix, b?: number, c?: number, d?: number, e?: number, f?: number) {
    this.state.m = typeof a === 'number' ? [a, b!, c!, d!, e!, f!] : [a.a, a.b, a.c, a.d, a.e, a.f];
  }
  resetTransform() { this.state.m = [1, 0, 0, 1, 0, 0]; }
  getTransform() {
    const [a, b, c, d, e, f] = this.state.m;
    if (typeof DOMMatrix === 'undefined') return { a, b, c, d, e, f } as DOMMatrix;
    return new DOMMatrix([a, b, c, d, e, f]);
  }
  setLineDash(dash: number[]) { this.state.dash = [...dash]; }
  getLineDash() { return this.state.dash; }

  private at(x: number, y: number): Point {
    const [a, b, c, d, e, f] = this.state.m;
    return [a * x + c * y + e, b * x + d * y + f];
  }
  private add(command: string, ...points: Point[]) {
    if (command === 'M' || !this.path.length) this.path.push({ d: '', points: [] });
    const sub = this.path[this.path.length - 1];
    sub.d += command + points.map(p => `${n(p[0])} ${n(p[1])}`).join(' ');
    sub.points.push(...points);
  }
  beginPath() { this.path = []; }
  moveTo(x: number, y: number) { this.add('M', this.at(x, y)); }
  lineTo(x: number, y: number) { this.add('L', this.at(x, y)); }
  bezierCurveTo(a: number, b: number, c: number, d: number, e: number, f: number) { this.add('C', this.at(a, b), this.at(c, d), this.at(e, f)); }
  quadraticCurveTo(a: number, b: number, c: number, d: number) { this.add('Q', this.at(a, b), this.at(c, d)); }
  closePath() { const sub = this.path[this.path.length - 1]; if (sub) sub.d += 'Z'; }
  rect(x: number, y: number, w: number, h: number) { this.moveTo(x, y); this.lineTo(x + w, y); this.lineTo(x + w, y + h); this.lineTo(x, y + h); this.closePath(); }
  arc() { /* pdf.js draws curves as Béziers */ }

  private style(stroke: boolean, fill: boolean, evenOdd: boolean): Omit<VObject, 'd' | 'box'> {
    const [a, b, c, d] = this.state.m;
    const scale = Math.sqrt(Math.abs(a * d - b * c));
    return {
      ...(fill && { fill: colour(this.state.fillStyle), ...(evenOdd && { evenOdd }) }),
      ...(stroke && {
        stroke: colour(this.state.strokeStyle), width: n(Math.max(0.2, this.state.lineWidth * scale)),
        ...(this.state.dash.length && { dash: this.state.dash.map(v => n(v * scale)) }),
      }),
      ...(this.state.globalAlpha < 1 && { alpha: n(this.state.globalAlpha) }),
    };
  }
  private coversPage([l, t, r, b]: Box) { return l <= 0 && t <= 0 && r >= this.canvas.width - 1 && b >= this.canvas.height - 1; }
  /** Adds an object as far as the clip lets it be seen. */
  private push(object: VObject) {
    const clip = this.state.clip;
    if (clip === undefined) { this.objects.push(object); return; }
    const [a, b] = [object.box, this.clips[clip].box];
    const box: Box = [Math.max(a[0], b[0]), Math.max(a[1], b[1]), Math.min(a[2], b[2]), Math.min(a[3], b[3])];
    if (box[0] <= box[2] && box[1] <= box[3]) this.objects.push({ ...object, box, clip });
  }
  private paint(stroke: boolean, fill: boolean, rule?: string) {
    const subs = this.path.filter(s => s.points.length > 1);
    if (!subs.length) return;
    const style = this.style(stroke, fill, rule === 'evenodd');
    // lines are picked one by one; a filled shape keeps its holes
    if (!fill) for (const sub of subs) this.push({ d: sub.d, ...style, box: boxOf(sub.points) });
    else {
      const box = boxOf(subs.flatMap(s => s.points));
      if (this.coversPage(box) && /^#f{3}(f{3})?$/i.test(style.fill!)) return; // the paper itself
      this.push({ d: subs.map(s => s.d).join(''), ...style, box });
    }
  }
  stroke() { this.paint(true, false); }
  fill(rule?: string) { this.paint(false, true, rule); }
  fillRect(x: number, y: number, w: number, h: number) { const keep = this.path; this.path = []; this.rect(x, y, w, h); this.fill(); this.path = keep; }
  strokeRect(x: number, y: number, w: number, h: number) { const keep = this.path; this.path = []; this.rect(x, y, w, h); this.stroke(); this.path = keep; }
  clip(rule?: string) {
    const points = this.path.flatMap(s => s.points);
    if (!points.length) return;
    const box = boxOf(points);
    if (this.coversPage(box)) return;
    const outer = this.state.clip === undefined ? undefined : this.clips[this.state.clip].box;
    this.clips.push({
      d: this.path.map(s => s.d).join(''), evenOdd: rule === 'evenodd' || undefined, parent: this.state.clip,
      box: outer ? [Math.max(box[0], outer[0]), Math.max(box[1], outer[1]), Math.min(box[2], outer[2]), Math.min(box[3], outer[3])] : box,
    });
    this.state.clip = this.clips.length - 1;
  }
  clearRect() {}

  drawImage(source: CanvasImageSource, ...args: number[]) {
    const size = source as { width: number; height: number };
    const [sx, sy, sw, sh] = args.length === 8 ? args : [0, 0, size.width, size.height];
    const [dx, dy, dw, dh] = args.length === 8 ? args.slice(4) : [args[0], args[1], args[2] ?? sw, args[3] ?? sh];
    if (!sw || !sh) return;
    const copy = document.createElement('canvas');
    copy.width = sw; copy.height = sh;
    const ctx = copy.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(source, sx, sy, sw, sh, 0, 0, sw, sh);
    const matrix = multiply(this.state.m, [dw / sw, 0, 0, dh / sh, dx, dy]);
    const corner = (x: number, y: number): Point => [matrix[0] * x + matrix[2] * y + matrix[4], matrix[1] * x + matrix[3] * y + matrix[5]];
    this.push({
      ...(this.state.globalAlpha < 1 && { alpha: n(this.state.globalAlpha) }),
      image: { href: copy.toDataURL('image/png'), matrix: matrix.map(n), width: sw, height: sh },
      box: boxOf([corner(0, 0), corner(sw, 0), corner(0, sh), corner(sw, sh)]),
    });
  }
  // shadings and tiling patterns are shown as flat grey
  createLinearGradient() { return { addColorStop() {} }; }
  createRadialGradient() { return { addColorStop() {} }; }
  createPattern() { return null; }
}

/** Gives the letters of each text run (boxes in page units) a common number. */
export function groupText(objects: VObject[], runs: Box[]) {
  for (const object of objects) {
    if (!object.fill || object.image) continue;
    const x = (object.box[0] + object.box[2]) / 2, y = (object.box[1] + object.box[3]) / 2;
    const run = runs.findIndex(([l, t, r, b]) => x >= l && x <= r && y >= t && y <= b);
    if (run >= 0) object.text = run;
  }
}

/** Reads a page. The document must be opened with `disableFontFace`, so letters are drawn as outlines. */
export async function readVectorPage(page: PDFPageProxy): Promise<VectorDoc> {
  const viewport = page.getViewport({ scale: 1 });
  const recorder = new Recorder(viewport.width, viewport.height);
  await page.render({ canvasContext: recorder, viewport } as never).promise;
  const { items } = await page.getTextContent();
  const runs = items.flatMap((item): Box[] => {
    if (!('str' in item) || !item.str.trim()) return [];
    const [a, b, c, d, e, f] = item.transform;
    const along = Math.hypot(a, b) || 1, up = Math.hypot(c, d) || 1;
    const height = item.height || up;
    const corner = (w: number, h: number) => viewport.convertToViewportPoint(e + (a / along) * w + (c / up) * h, f + (b / along) * w + (d / up) * h) as Point;
    const box = boxOf([corner(0, -height * 0.3), corner(item.width, -height * 0.3), corner(0, height * 1.1), corner(item.width, height * 1.1)]);
    return [[box[0] - 0.5, box[1] - 0.5, box[2] + 0.5, box[3] + 0.5]];
  });
  groupText(recorder.objects, runs);
  return { width: viewport.width, height: viewport.height, objects: recorder.objects, clips: recorder.clips };
}

/** A page with no lines and no letters (a scan) has nothing to pick: it is edited as pixels instead. */
export const isVector = (doc: VectorDoc) => doc.objects.some(o => !o.image);

/** An object's box as seen after the rotation. */
export function viewBoxOf(doc: VectorDoc, [a, b, c, d]: Box, rot: Rot): Box {
  const size = { w0: doc.width, h0: doc.height };
  const [p, q] = [baseToFrame(size, rot, { x: a, y: b }), baseToFrame(size, rot, { x: c, y: d })];
  return boxOf([[p.x, p.y], [q.x, q.y]]);
}

/** The SVG matrix that shows the page turned by `rot`. */
export function rotation(doc: VectorDoc, rot: Rot): string {
  const { width: w, height: h } = doc;
  return { 0: 'matrix(1 0 0 1 0 0)', 90: `matrix(0 1 -1 0 ${n(h)} 0)`, 180: `matrix(-1 0 0 -1 ${n(w)} ${n(h)})`, 270: `matrix(0 -1 1 0 0 ${n(w)})` }[rot];
}

const clipPath = (clip: Clip, id: string, prefix: string) =>
  `<clipPath id="${id}"${clip.parent === undefined ? '' : ` clip-path="url(#${prefix}${clip.parent})"`}><path d="${clip.d}"${clip.evenOdd ? ' clip-rule="evenodd"' : ''}/></clipPath>`;

/** 0 is the normal picture, 1 and up are the others. */
export type Part = number;
export const partOf = (view: View, index: number): Part => (view.views?.findIndex(g => g.includes(index)) ?? -1) + 1;

/** The part of the page a picture shows: the crop for the normal one, a frame around its objects for the port one. */
export function partFrame(doc: VectorDoc, view: View, part: Part): Rect {
  if (part === 0) return view.crop ?? { x: 0, y: 0, ...frameSize({ w0: doc.width, h0: doc.height }, view.rot) };
  const boxes = (view.views?.[part - 1] ?? []).filter(i => !view.removed.has(i)).map(i => viewBoxOf(doc, doc.objects[i].box, view.rot));
  if (!boxes.length) return { x: 0, y: 0, w: 1, h: 1 };
  const [l, t, r, b] = union(boxes);
  const pad = Math.max(r - l, b - t) * 0.04 + 1;
  return { x: l - pad, y: t - pad, w: r - l + 2 * pad, h: b - t + 2 * pad };
}

export function toSvg(doc: VectorDoc, vw: View, part: Part = 0): string {
  const { removed, rot } = vw;
  const view = partFrame(doc, vw, part);
  const inside = (o: VObject) => {
    const [l, t, r, b] = viewBoxOf(doc, o.box, rot);
    return r >= view.x && l <= view.x + view.w && b >= view.y && t <= view.y + view.h;
  };
  const kept = doc.objects.filter((o, i) => !removed.has(i) && partOf(vw, i) === part && inside(o));
  const clips = new Set<number>();
  for (const o of kept) for (let c = o.clip; c !== undefined && !clips.has(c); c = doc.clips![c].parent) clips.add(c);
  const defs = [...clips].sort((a, b) => a - b).map(i => clipPath(doc.clips![i], `c${i}`, 'c')).join('');
  const body = kept.map(o => {
    const clip = o.clip === undefined ? '' : ` clip-path="url(#c${o.clip})"`;
    const alpha = o.alpha === undefined ? '' : ` opacity="${o.alpha}"`;
    if (o.image) {
      // the clip is in page units, so it wraps the picture instead of sitting inside its transform
      return `<g${clip}${alpha}><image width="${o.image.width}" height="${o.image.height}" preserveAspectRatio="none" transform="matrix(${o.image.matrix.join(' ')})" href="${o.image.href}"/></g>`;
    }
    return `<path d="${o.d}" fill="${o.fill ?? 'none'}"${o.evenOdd ? ' fill-rule="evenodd"' : ''}${o.stroke ? ` stroke="${o.stroke}" stroke-width="${o.width}" stroke-linecap="round"` : ''}${o.dash ? ` stroke-dasharray="${o.dash.join(' ')}"` : ''}${alpha}${clip}/>`;
  }).join('');
  const zoom = 2400 / Math.max(view.w, view.h);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${Math.round(view.w * zoom)}" height="${Math.round(view.h * zoom)}" viewBox="${n(view.x)} ${n(view.y)} ${n(view.w)} ${n(view.h)}"><g transform="${rotation(doc, rot)}">${defs && `<defs>${defs}</defs>`}${body}</g></svg>`;
}

export type Direction = 'top' | 'right' | 'bottom' | 'left';
/** Drawn objects that together stand for one port. */
export interface PortMark { objects: number[]; dir: Direction }

const CLOCKWISE: Direction[] = ['top', 'right', 'bottom', 'left'];
export const turnDirection = (dir: Direction, by: 90 | 270) => CLOCKWISE[(CLOCKWISE.indexOf(dir) + by / 90) % 4];

const union = (boxes: Box[]): Box => [Math.min(...boxes.map(b => b[0])), Math.min(...boxes.map(b => b[1])), Math.max(...boxes.map(b => b[2])), Math.max(...boxes.map(b => b[3]))];
const touch = (a: Box, b: Box) => a[0] <= b[2] + 0.5 && b[0] <= a[2] + 0.5 && a[1] <= b[3] + 0.5 && b[1] <= a[3] + 0.5;

/** Where the marks lie on the finished picture, in percent; marks deleted or cropped away are left out. */
export function placePorts(doc: VectorDoc, view: View, marks: PortMark[], part: Part = 0) {
  const shown = partFrame(doc, view, part);
  return marks.flatMap(({ objects, dir }) => {
    const left = objects.filter(i => !view.removed.has(i) && partOf(view, i) === part);
    if (!left.length || partOf(view, objects[0]) !== part) return [];
    const [l, t, r, b] = union(left.map(i => viewBoxOf(doc, doc.objects[i].box, view.rot)));
    const x = (((l + r) / 2 - shown.x) / shown.w) * 100, y = (((t + b) / 2 - shown.y) / shown.h) * 100;
    return x < 0 || x > 100 || y < 0 || y > 100 ? [] : [{ objects, x, y, dir }];
  });
}

/**
 * Turns the picked objects into ports, or back: objects that touch make one port (a box drawn
 * as four lines), objects apart make one each. A new port points to the nearest picture edge.
 */
export function togglePorts(doc: VectorDoc, view: View, picked: number[]): PortMark[] {
  const marks = view.ports ?? [];
  const others = marks.filter(m => !m.objects.some(i => picked.includes(i)));
  if (picked.every(i => marks.some(m => m.objects.includes(i)))) return others;
  const groups: { objects: number[]; box: Box }[] = [];
  for (const i of picked) {
    let next = { objects: [i], box: doc.objects[i].box };
    for (let g = groups.findIndex(o => touch(o.box, next.box)); g >= 0; g = groups.findIndex(o => touch(o.box, next.box))) {
      const [other] = groups.splice(g, 1);
      next = { objects: [...other.objects, ...next.objects], box: union([other.box, next.box]) };
    }
    groups.push(next);
  }
  return [...others, ...groups.map(({ objects }) => {
    const [at] = placePorts(doc, view, [{ objects, dir: 'left' }], partOf(view, objects[0]));
    const gaps = at ? { left: at.x, right: 100 - at.x, top: at.y, bottom: 100 - at.y } : { left: 0 };
    return { objects, dir: Object.entries(gaps).sort((a, b) => a[1] - b[1])[0][0] as Direction };
  })];
}

export const ARROW_DIRECTION: Record<string, Direction> = { ArrowUp: 'top', ArrowRight: 'right', ArrowDown: 'bottom', ArrowLeft: 'left' };

/** Width and height a picture from `toSvg` was made with. */
export function svgSize(url: string): { width: number; height: number } | null {
  const m = decodeURIComponent(url.slice(url.indexOf(',') + 1)).match(/<svg[^>]*? width="(\d+)" height="(\d+)"/);
  return m ? { width: Number(m[1]), height: Number(m[2]) } : null;
}

export const svgDataUrl = (svg: string) => `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
