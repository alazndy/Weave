import React, { useContext, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { PropertiesCard } from '../components/layout/FloatingCards';
import { GROUP, InRibbon, PropertiesSlot, RibbonButton, RibbonGroup } from '../components/layout/Ribbon';
import { Eye, FileDown, Ruler, Scissors, SquareSplitHorizontal, StickyNote, ZoomIn, CheckCheck, Triangle, RectangleHorizontal as FrameIcon, Waypoints, UnfoldHorizontal as Unfold } from 'lucide-react';
import type { Callout } from '../types';
import { MATERIALS, massKg } from './materials';
import { svgToEntities, writeDxf } from './dxf';
import { angleAt, angleSide, foot, kindFor, offsetFor, towardsArc } from './smartDimension';
import { useTranslation } from 'react-i18next';
import type { PageDrawing, ProjectModel } from '../types';
import { useDocumentT } from '../i18nDocument';
import { useGeometries, useGeometry, useSections, useFlat, getFlat } from './useGeometry';
import { ExplodedView } from './ExplodedView';
import type { AssemblyPart } from './exploded';
import type { DrawingGeometry, SectionGeometry, ViewLines } from './geometry';
import { arrowDirection, cutAxis, modelPoint, nextLetter, steppedCut, sectionView, type Detail, type FlatView, type Section } from './extraViews';
import { anchors, axisLines, dimensionGeometry, dimensionLabel, dimensionTolerance, takesFit, toleranceText, viewArcs, viewCircles, type Dimension } from './dimensions';
import { CELL, GDT_SYMBOLS, controlFrame, datumMark, nextDatum, type Gdt } from './gdt';
import { FlatPatternView, flatEntities } from './FlatPatternView';
import { nextInRun, startRun, type Run, type Series } from './series';
import { finishSymbol, threadArc, threadMajor, threadSides, type Finish } from './annotations';
import { SCALES, scaleLabel } from './layout';
import { layoutKey, placeExtra, placeBox, relayout } from './createDrawing';
import { project, type P2, type P3, type ViewKind } from './views';

export interface DrawingSheetProps {
  drawing: PageDrawing;
  model: ProjectModel | undefined;
  /** The parts of the assembly on an assembly sheet. */
  parts?: AssemblyPart[];
  paper: [number, number];
  /** Sheet size in canvas pixels. */
  width: number;
  height: number;
  projection: 'first' | 'third';
  onChange: (drawing: PageDrawing) => void;
  onCheckpoint: () => void;
  onProjectionChange: (projection: 'first' | 'third') => void;
}

type Mode = 'dimension' | 'section' | 'detail' | 'note' | 'finish' | 'datum' | 'gdt' | null;
/** Tools that take two clicks: the point on the part, then where the text goes. */
const TWO_CLICK = ['note', 'datum', 'gdt'];
/** The dimension being made: first point, then a pair or a circle that follows the cursor until placed. */
type Pick = {
  frame: string; a: P3; b?: P3; radius?: number; cursor?: P2;
  /** a-b is a straight edge, so a second edge can still be picked. */
  edge?: boolean;
  /** An arc (radius) rather than a full circle (diameter). */
  arc?: boolean;
  second?: 'distance' | 'angle'; c?: P3; d?: P3;
};
/** `view` is a standard view kind or the letter of a section or detail. */
type Target = { view?: string; dimension?: string; cut?: string; note?: string };
type Drag = Target & { start: P2; origin: PageDrawing; moved: boolean };

/** One thing drawn on the sheet that dimensions can sit on. */
interface Frame {
  key: string;
  kind: ViewKind;
  x: number;
  y: number;
  scale: number;
  bounds: ViewLines['bounds'];
  /** What dimensions on this frame anchor to; undefined while a section is being computed. */
  g?: DrawingGeometry;
  section?: Section;
  cut?: SectionGeometry;
  detail?: Detail;
}

const mapper = (f: Frame) => {
  const [a, b, c, d] = f.bounds;
  return ([u, v]: P2): P2 => [f.x + (u - (a + c) / 2) * f.scale, f.y - (v - (b + d) / 2) * f.scale];
};
const unmapper = (f: Frame) => {
  const [a, b, c, d] = f.bounds;
  return ([x, y]: P2): P2 => [(x - f.x) / f.scale + (a + c) / 2, (f.y - y) / f.scale + (b + d) / 2];
};

const path = (lines: P2[][], map: (p: P2) => P2) =>
  lines.map(line => line.map((p, i) => `${i ? 'L' : 'M'}${map(p).map(n => n.toFixed(3)).join(' ')}`).join('')).join('');

const arrow = ([x, y]: P2, [dx, dy]: P2) =>
  `M${x} ${y}L${x - dx * 2.8 - dy * 0.5} ${y - dy * 2.8 + dx * 0.5}L${x - dx * 2.8 + dy * 0.5} ${y - dy * 2.8 - dx * 0.5}Z`;

function download(dxf: string, name: string) {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([dxf], { type: 'application/dxf' }));
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}

export const DrawingSheet: React.FC<DrawingSheetProps> = ({
  drawing, model, parts, paper, width, height, projection, onChange, onCheckpoint, onProjectionChange,
}) => {
  const { t } = useTranslation();
  const dt = useDocumentT();
  const { geometry: g, failed } = useGeometry(model);
  const { geometries, failed: partsFailed } = useGeometries(parts?.map(p => p.model.step) ?? []);
  const svg = useRef<SVGSVGElement>(null);
  const drag = useRef<Drag | null>(null);
  const [mode, setMode] = useState<Mode>(null);
  /** The arrow point of a note, once clicked; the next click puts the text. */
  const [half, setHalf] = useState(false);
  const [stepped, setStepped] = useState(false);
  /** Points a stepped cut must pass through, picked so far in one view. */
  const [through, setThrough] = useState<{ frame: string; points: P3[] } | null>(null);
  const stepping = mode === 'section' && stepped;
  const [noteTip, setNoteTip] = useState<P2 | null>(null);
  const [picked, setPicked] = useState<Pick | null>(null);
  const [series, setSeries] = useState<Series | 'single'>('single');
  const [run, setRun] = useState<Run & { added: string } | null>(null);
  // an undo that removes the last dimension of a run ends it
  const running = mode === 'dimension' && run && drawing.dimensions.some(d => d.id === run.added) ? run : null;
  const propertiesSlot = useContext(PropertiesSlot);
  const [selected, setSelected] = useState<Target>({});
  /** Preview while a detail circle or a cutting line is being dragged. */
  const [stroke, setStroke] = useState<{ frame: Frame; from: P2; to: P2 } | null>(null);
  const [moving, setMoving] = useState<{ letter: string; at: number } | null>(null);
  const cuts = drawing.sections ?? [];
  const computed = useSections(model, cuts);
  const flat = useFlat(model, drawing.flat?.k);
  const latest = useRef(drawing);
  latest.current = drawing;

  const toggleFlat = async () => {
    onCheckpoint();
    if (drawing.flat) { onChange({ ...drawing, flat: undefined }); setSelected({}); return; }
    const k = 0.44;
    const pattern = await getFlat(model!.step, k).catch(() => null);
    const [a, b, c, d] = pattern?.bounds ?? [0, 0, 60, 10];
    const at = placeBox(latest.current, g!, paper, { w: (c - a) * latest.current.scale, h: (d - b) * latest.current.scale });
    onChange({ ...latest.current, flat: { ...at, k } });
  };

  const frames: Frame[] = !g ? [] : [
    ...drawing.views.map(v => ({ key: v.kind, kind: v.kind, x: v.x, y: v.y, scale: drawing.scale, bounds: g.views[v.kind].bounds, g })),
    ...cuts.map((s, i): Frame => {
      const cut = computed[i];
      return {
        key: s.letter, kind: sectionView(s.axis), x: s.x, y: s.y, scale: drawing.scale,
        bounds: cut?.faces.length ? cut.lines.bounds : g.views[sectionView(s.axis)].bounds,
        g: cut && dimensionGeometry(g, cut), section: s, cut,
      };
    }),
    ...(drawing.details ?? []).map((d): Frame => {
      const [u, v] = project(d.view, d.center);
      return { key: d.letter, kind: d.view, x: d.x, y: d.y, scale: d.scale, bounds: [u - d.radius, v - d.radius, u + d.radius, v + d.radius], g, detail: d };
    }),
  ];
  const frameOf = (key: string) => frames.find(f => f.key === key);
  const letters = [...cuts.map(s => s.letter), ...(drawing.details ?? []).map(d => d.letter)];

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).closest('input, textarea, select, [role="dialog"]')) return;
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (e.key === 'Escape') {
        if (noteTip) setNoteTip(null);
        else if (picked) setPicked(null);
        else if (run) setRun(null);
        else if (through) setThrough(null);
        else { setMode(null); setSelected({}); }
      }
      if (!e.ctrlKey && !e.metaKey && !e.altKey && !drawing.exploded && e.key.toLowerCase() === 'd') { setMode('dimension'); setPicked(null); }
      if (!e.ctrlKey && !e.metaKey && !e.altKey && e.key.toLowerCase() === 'n') { setMode('note'); setNoteTip(null); setPicked(null); }
      if (e.key === 'Enter' && stepping && through) finishStepped();
      if (e.key !== 'Delete' && e.key !== 'Backspace') return;
      const letter = selected.view && letters.includes(selected.view) ? selected.view : undefined;
      if (selected.view === 'flat' && drawing.flat) { onCheckpoint(); onChange({ ...drawing, flat: undefined }); setSelected({}); return; }
      if (!selected.dimension && !letter && !selected.note) return;
      onCheckpoint();
      if (selected.note) {
        onChange({ ...drawing, callouts: (drawing.callouts ?? []).filter(c => c.id !== selected.note) });
        setSelected({});
        return;
      }
      onChange(letter
        ? {
            ...drawing,
            sections: cuts.filter(s => s.letter !== letter),
            details: (drawing.details ?? []).filter(d => d.letter !== letter),
            dimensions: drawing.dimensions.filter(d => d.on !== letter),
          }
        : { ...drawing, dimensions: drawing.dimensions.filter(d => d.id !== selected.dimension) });
      setSelected({});
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  // Runs on whichever drawing page is shown (also during PDF export), so every sheet follows the project settings.
  const key = layoutKey(paper, projection);
  useEffect(() => {
    if (g && drawing.laidOutFor !== key && (!drawing.exploded || geometries)) onChange(relayout(drawing, g, paper, projection, geometries));
  }, [g, key, drawing.laidOutFor, !!geometries]);

  const toMm = (e: React.PointerEvent): P2 => {
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(svg.current!.getScreenCTM()!.inverse());
    return [p.x, p.y];
  };

  const startDrag = (e: React.PointerEvent, what: Target) => {
    if (e.button !== 0 || mode) return;
    e.stopPropagation();
    setSelected(what);
    drag.current = { ...what, start: toMm(e), origin: drawing, moved: false };
    svg.current!.setPointerCapture(e.pointerId);
  };

  const snapCut = (frame: Frame, section: { parent: FlatView; axis: number }, at: P2) => {
    const value = modelPoint(section.parent, unmapper(frame)(at))[section.axis];
    const near = (points: P3[]) => points.map(p => p[section.axis])
      .filter(n => Math.abs(n - value) * frame.scale < 2.5)
      .sort((a, b) => Math.abs(a - value) - Math.abs(b - value))[0];
    return near(g!.circles.map(c => c.center)) ?? near(g!.points) ?? Math.round(value * 100) / 100;
  };

  /** A drag on a view while the section or detail tool is on. */
  const useTool = (e: React.PointerEvent, frame: Frame) => {
    if (e.button !== 0 || !g || frame.key !== frame.kind || frame.kind === 'iso') return;
    e.stopPropagation();
    setStroke({ frame, from: toMm(e), to: toMm(e) });
    svg.current!.setPointerCapture(e.pointerId);
  };

  const onPointerMove = (e: React.PointerEvent) => {
    if (stroke) { setStroke({ ...stroke, to: toMm(e) }); return; }
    if (picked && (picked.b || picked.radius !== undefined)) { setPicked({ ...picked, cursor: toMm(e) }); return; }
    const d = drag.current;
    if (!d) return;
    const [x, y] = toMm(e);
    const dx = x - d.start[0], dy = y - d.start[1];
    if (!d.moved) {
      if (Math.hypot(dx, dy) < 1) return;
      d.moved = true;
      if (!d.cut) onCheckpoint();
    }
    if (d.cut) {
      const section = cuts.find(s => s.letter === d.cut)!;
      setMoving({ letter: d.cut, at: snapCut(frameOf(section.parent)!, section, [x, y]) });
    } else if (d.note) {
      onChange({ ...d.origin, callouts: d.origin.callouts?.map(c => c.id === d.note ? { ...c, x: c.x + dx, y: c.y + dy } : c) });
    } else if (d.view) {
      const move = <T extends { x: number; y: number }>(v: T): T => ({ ...v, x: v.x + dx, y: v.y + dy });
      onChange({
        ...d.origin,
        views: d.origin.views.map(v => v.kind === d.view ? move(v) : v),
        sections: d.origin.sections?.map(s => s.letter === d.view ? move(s) : s),
        details: d.origin.details?.map(t => t.letter === d.view ? move(t) : t),
        ...(d.view === 'flat' && d.origin.flat && { flat: move(d.origin.flat) }),
      });
    } else {
      onChange({
        ...d.origin,
        dimensions: d.origin.dimensions.map(dim => {
          if (dim.id !== d.dimension) return dim;
          const on = frameOf(dim.on ?? dim.view);
          const [x, y] = dim.kind === 'radius' && on?.g ? leader(on, 'radius', dim.a, dim.radius!) : [Math.SQRT1_2, -Math.SQRT1_2];
          const step = dim.kind === 'vertical' || dim.upright ? -dx : dim.kind === 'diameter' || dim.kind === 'radius' ? dx * x + dy * y : dy;
          return { ...dim, offset: dim.offset + step };
        }),
      });
    }
  };

  /** The cut through the picked points: the line runs the way they are spread the most. */
  const steppedSection = (frame: Frame, points: P3[]) => {
    const view = frame.kind as FlatView;
    const flat = points.map(p => project(view, p));
    const spread = (i: 0 | 1) => Math.max(...flat.map(p => p[i])) - Math.min(...flat.map(p => p[i]));
    const line = spread(0) >= spread(1) ? 'horizontal' : 'vertical';
    const axis = cutAxis(view, line);
    return { parent: view, axis, ...steppedCut(points, axis, cutAxis(view, line === 'horizontal' ? 'vertical' : 'horizontal')) };
  };

  const finishStepped = () => {
    const frame = through && through.points.length > 1 && frameOf(through.frame);
    if (!frame || !g) return;
    const section: Section = { letter: nextLetter(letters), ...steppedSection(frame, through!.points), x: 0, y: 0 };
    onCheckpoint();
    onChange({ ...drawing, sections: [...cuts, { ...section, ...placeExtra(drawing, g, paper, section) }] });
    setThrough(null);
    setMode(null);
  };

  const onPointerUp = () => {
    if (stroke && g) {
      const { frame, from, to } = stroke;
      const view = frame.kind as FlatView;
      const dx = to[0] - from[0], dy = to[1] - from[1];
      if (mode === 'section') {
        const axis = cutAxis(view, Math.abs(dx) >= Math.abs(dy) ? 'horizontal' : 'vertical');
        const section: Section = { letter: nextLetter(letters), parent: view, axis, at: snapCut(frame, { parent: view, axis }, from), x: 0, y: 0, ...(half ? { half: true } : {}) };
        onCheckpoint();
        onChange({ ...drawing, sections: [...cuts, { ...section, ...placeExtra(drawing, g, paper, section) }] });
        setMode(null);
      } else if (Math.hypot(dx, dy) >= 2) {
        const radius = Math.hypot(dx, dy) / frame.scale;
        const scale = SCALES.filter(s => s <= drawing.scale * 2).sort((a, b) => b - a)[0];
        const detail: Detail = { letter: nextLetter(letters), view, center: modelPoint(view, unmapper(frame)(from)), radius, scale, x: 0, y: 0 };
        onCheckpoint();
        onChange({ ...drawing, details: [...(drawing.details ?? []), { ...detail, ...placeExtra(drawing, g, paper, detail) }] });
        setMode(null);
      }
      setStroke(null);
    }
    if (moving) {
      onCheckpoint();
      onChange({ ...drawing, sections: cuts.map(s => s.letter === moving.letter ? { ...s, at: moving.at } : s) });
      setMoving(null);
    }
    drag.current = null;
  };

  const target = (f: Frame) => ({ view: f.kind, on: f.section || f.detail ? f.key : undefined });
  const addRun = (parts: Omit<Dimension, 'id' | 'view'>[], frame: Frame, next: Run) => {
    const added = parts.map(p => ({ ...target(frame), ...p, id: crypto.randomUUID() }));
    onCheckpoint();
    onChange({ ...drawing, dimensions: [...drawing.dimensions, ...added] });
    setRun({ ...next, added: added[added.length - 1].id });
  };

  const pickPoint = (frame: Frame, point: P3) => {
    if (stepping) {
      const before = through?.frame === frame.key ? through.points : [];
      setThrough({ frame: frame.key, points: [...before, point] });
      return;
    }
    if (running?.frame === frame.key) {
      const next = nextInRun(running, point, p => mapper(frame)(project(frame.kind, p)));
      addRun([next.dimension], frame, next.run);
      return;
    }
    setRun(null);
    if (!picked || picked.frame !== frame.key) setPicked({ frame: frame.key, a: point });
    else setPicked({ ...picked, b: point });
  };

  /** The dimension the cursor currently describes, or null while still picking. */
  const draft = (cursor: P2 | undefined): Dimension | null => {
    const frame = picked && frameOf(picked.frame);
    if (!frame || !picked || !cursor || (!picked.b && picked.radius === undefined)) return null;
    const a = mapper(frame)(project(frame.kind, picked.a));
    const b = picked.b ? mapper(frame)(project(frame.kind, picked.b)) : a;
    const base = { ...target(frame), id: 'draft', a: picked.a, b: picked.b };
    const onPaper = (p: P3) => mapper(frame)(project(frame.kind, p));
    if (series !== 'single') {
      const { dimensions } = startRun(series, frame.key, picked.a, picked.b!, cursor, onPaper);
      return { ...base, ...dimensions[dimensions.length - 1] };
    }
    if (picked.second === 'angle') {
      const c = onPaper(picked.c!), d = onPaper(picked.d!);
      const vertex = angleAt(a, b, c, d)!;
      const from = (p: P2, q: P2): P2 => [p[0] - q[0], p[1] - q[1]];
      return {
        ...base, kind: 'angle', c: picked.c, d: picked.d,
        side: angleSide(from(b, a), from(d, c), from(cursor, vertex)),
        offset: Math.hypot(...from(cursor, vertex)),
      };
    }
    if (picked.second === 'distance') {
      const c = onPaper(picked.c!);
      return { ...base, kind: 'distance', c: picked.c, offset: offsetFor('aligned', foot(c, a, b), c, cursor) };
    }
    const kind = picked.b ? kindFor(a, b, cursor) : picked.arc ? 'radius' : 'diameter';
    const radius = picked.radius === undefined ? 0 : picked.radius * frame.scale;
    const chamfer = picked.edge && kind === 'aligned' && Math.abs(Math.abs(a[0] - b[0]) - Math.abs(a[1] - b[1])) < 0.01;
    return { ...base, kind, ...(chamfer && { chamfer }), radius: picked.radius, offset: offsetFor(picked.b ? kind : 'diameter', a, b, cursor, radius, picked.b ? undefined : leader(frame, kind, picked.a, picked.radius!)) };
  };

  const placeNote = (e: React.PointerEvent) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    const at = toMm(e);
    if (!noteTip) { setNoteTip(at); return; }
    const id = crypto.randomUUID();
    const leaderless = mode === 'note' && Math.hypot(at[0] - noteTip[0], at[1] - noteTip[1]) < 2;
    const kind = mode === 'datum' ? { datum: true, text: nextDatum((drawing.callouts ?? []).filter(c => c.datum).map(c => c.text)) }
      : mode === 'gdt' ? { gdt: { symbol: 'flatness' as const, datums: '' }, text: '0.1' }
      : { text: dt('drawing.note.default') };
    onCheckpoint();
    onChange({ ...drawing, callouts: [...(drawing.callouts ?? []), { id, ...kind, x: at[0], y: at[1], tip: leaderless ? undefined : noteTip }] });
    setSelected({ note: id });
    setNoteTip(null);
    setMode(null);
  };

  const placeFinish = (e: React.PointerEvent) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    const [x, y] = toMm(e);
    const id = crypto.randomUUID();
    onCheckpoint();
    onChange({ ...drawing, callouts: [...(drawing.callouts ?? []), { id, text: 'Ra 3.2', x, y, finish: 'machined' }] });
    setSelected({ note: id });
    setMode(null);
  };

  const place = (e: React.PointerEvent) => {
    const dimension = draft(toMm(e));
    if (e.button !== 0 || !dimension) return;
    e.stopPropagation();
    if (series !== 'single') {
      const frame = frameOf(picked!.frame)!;
      const started = startRun(series, frame.key, picked!.a, picked!.b!, toMm(e), p => mapper(frame)(project(frame.kind, p)));
      addRun(started.dimensions, frame, started.run);
    } else {
      onCheckpoint();
      onChange({ ...drawing, dimensions: [...drawing.dimensions, { ...dimension, id: crypto.randomUUID() }] });
    }
    setPicked(null);
  };

  /** The visible curves of one arc in a frame, view coordinates. */
  const arcLines = (frame: Frame, center: P3, radius: number) => {
    const [cu, cv] = project(frame.kind, center);
    const drawn = frame.section ? frame.cut?.lines.visible ?? [] : frame.g!.views[frame.kind].visible;
    return drawn.filter(line => line.length > 2 && line.every(([u, v]) => Math.abs(Math.hypot(u - cu, v - cv) - radius) < 0.05));
  };
  /** Paper direction of a leader: up-right for a circle, through its middle for an arc. */
  const leader = (frame: Frame, kind: Dimension['kind'], center: P3, radius: number): P2 => {
    const lines = kind === 'radius' ? arcLines(frame, center, radius) : [];
    if (lines.length === 0) return [Math.SQRT1_2, -Math.SQRT1_2];
    const [u, v] = towardsArc(project(frame.kind, center), lines);
    return [u, -v];
  };

  const renderDimension = (dim: Dimension) => {
    const frame = frameOf(dim.on ?? dim.view);
    if (!frame?.g) return null;
    const map = mapper(frame);
    const label = dimensionLabel(dim, frame.g);
    const found = anchors(dim, frame.g);
    const color = label === null ? '#dc2626' : selected.dimension === dim.id ? '#2563eb' : '#000';
    const a = map(project(dim.view, found?.a ?? dim.a));
    const b = map(project(dim.view, found?.b ?? dim.b ?? dim.a));
    const tolerance = label === null ? null : toleranceText(dimensionTolerance(dim, frame.g));
    const tolText = !tolerance ? '' : 'symmetric' in tolerance ? ` ${tolerance.symmetric}` : ` ${tolerance.upper}/${tolerance.lower}`;
    const text = label ?? dt('drawing.detached');
    let lines = '', heads = '', at: P2, angle = 0;
    const onPaper = (p: P3) => map(project(dim.view, p));
    let anchor: 'start' | 'middle' | 'end' = 'middle';
    if (dim.kind === 'ordinate') {
      // only an extension line: the value stands at its end, reading away from the part
      if (dim.upright) {
        const x = a[0] - dim.offset;
        lines = `M${b[0]} ${b[1]}L${x} ${b[1]}`;
        anchor = x < b[0] ? 'end' : 'start';
        at = [x + (anchor === 'end' ? -1 : 1), b[1] + 1.2];
      } else {
        const y = a[1] + dim.offset;
        lines = `M${b[0]} ${b[1]}L${b[0]} ${y}`;
        anchor = y > b[1] ? 'end' : 'start';
        at = [b[0] + 1.2, y + (anchor === 'end' ? 1 : -1)];
        angle = -90;
      }
    } else if (dim.kind === 'angle') {
      const c = onPaper(found?.c ?? dim.c!), d = onPaper(found?.d ?? dim.d!);
      const vertex = angleAt(a, b, c, d) ?? a;
      const [s, t] = dim.side ?? [1, 1];
      const ray = (from: P2, to: P2, sign: number) => Math.atan2((to[1] - from[1]) * sign, (to[0] - from[0]) * sign);
      const start = ray(a, b, s);
      let sweep = ray(c, d, t) - start;
      sweep -= 2 * Math.PI * Math.round(sweep / (2 * Math.PI));
      const r = Math.max(Math.abs(dim.offset), 4);
      const on = (turn: number, radius = r): P2 => [vertex[0] + radius * Math.cos(turn), vertex[1] + radius * Math.sin(turn)];
      const from = on(start), to = on(start + sweep);
      const tangent = (turn: number): P2 => { const way = Math.sign(sweep) || 1; return [-Math.sin(turn) * way, Math.cos(turn) * way]; };
      const out = tangent(start + sweep), back = tangent(start);
      lines = `M${vertex[0]} ${vertex[1]}L${on(start, r + 2)}M${vertex[0]} ${vertex[1]}L${on(start + sweep, r + 2)}M${from}A${r} ${r} 0 0 ${sweep > 0 ? 1 : 0} ${to}`;
      heads = arrow(to, out) + arrow(from, [-back[0], -back[1]]);
      at = on(start + sweep / 2, r + 3.5);
    } else if (dim.kind === 'diameter' || dim.kind === 'radius') {
      const size = found?.radius ?? dim.radius ?? 0;
      const r = size * frame.scale, [x, y] = leader(frame, dim.kind, found?.a ?? dim.a, size);
      const rim: P2 = [a[0] + r * x, a[1] + r * y];
      const end: P2 = [rim[0] + dim.offset * x, rim[1] + dim.offset * y];
      const side = x < 0 ? -1 : 1; // the text shelf runs away from the part
      at = [end[0] + side, end[1] - 1];
      lines = `M${rim[0]} ${rim[1]}L${end[0]} ${end[1]}h${side * ((text.length + tolText.length) * 2.1 + 1)}`;
      heads = arrow(rim, [-x, -y]);
    } else {
      let p: P2, q: P2, n: P2;
      if (dim.kind === 'horizontal') {
        const y = Math.max(a[1], b[1]) + dim.offset;
        [p, q, n] = [[Math.min(a[0], b[0]), y], [Math.max(a[0], b[0]), y], [0, -1]];
        lines = `M${a[0]} ${a[1]}L${a[0]} ${y + 1.5}M${b[0]} ${b[1]}L${b[0]} ${y + 1.5}`;
      } else if (dim.kind === 'vertical') {
        const x = Math.min(a[0], b[0]) - dim.offset;
        [p, q, n] = [[x, Math.max(a[1], b[1])], [x, Math.min(a[1], b[1])], [-1, 0]];
        lines = `M${a[0]} ${a[1]}L${x - 1.5} ${a[1]}M${b[0]} ${b[1]}L${x - 1.5} ${b[1]}`;
      } else {
        // a distance runs from the second edge square onto the first
        const to = dim.kind === 'distance' ? onPaper(found?.c ?? dim.c!) : b;
        const from = dim.kind === 'distance' ? foot(to, a, b) : a;
        const length = Math.hypot(to[0] - from[0], to[1] - from[1]) || 1;
        n = [(to[1] - from[1]) / length, -(to[0] - from[0]) / length];
        p = [from[0] - n[0] * dim.offset, from[1] - n[1] * dim.offset];
        q = [to[0] - n[0] * dim.offset, to[1] - n[1] * dim.offset];
        lines = `M${from[0]} ${from[1]}L${p[0]} ${p[1]}M${to[0]} ${to[1]}L${q[0]} ${q[1]}`;
      }
      const length = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1;
      const unit: P2 = [(q[0] - p[0]) / length, (q[1] - p[1]) / length];
      lines += `M${p[0]} ${p[1]}L${q[0]} ${q[1]}`;
      heads = arrow(q, unit) + arrow(p, [-unit[0], -unit[1]]);
      at = [(p[0] + q[0]) / 2 + n[0] * 1.2, (p[1] + q[1]) / 2 + n[1] * 1.2];
      angle = Math.atan2(unit[1], unit[0]) * 180 / Math.PI;
      if (angle > 89.9 || angle < -90.1) angle += 180; // read from below or from the right
    }
    return (
      <g key={dim.id} data-dimension={dim.id} style={{ cursor: 'move' }} onPointerDown={e => startDrag(e, { dimension: dim.id })}>
        <path d={lines} fill="none" stroke={color} strokeWidth={0.25} />
        <path d={heads} fill={color} />
        <text x={at[0]} y={at[1]} fill={color} fontSize={3.5} textAnchor={dim.kind !== 'diameter' && dim.kind !== 'radius' ? anchor : at[0] < a[0] ? 'end' : 'start'}
          transform={angle ? `rotate(${angle} ${at[0]} ${at[1]})` : undefined}>
          {text}{tolText && <tspan fontSize={2.6}>{tolText}</tspan>}
        </text>
      </g>
    );
  };

  /** Threads given on diameter dimensions, drawn on their holes: face-on as an arc, from the side as hidden lines. */
  const threads = (frame: Frame, hidden: boolean) => {
    if (frame.kind === 'iso') return null;
    const map = mapper(frame);
    return drawing.dimensions.map(d => {
      const major = d.kind === 'diameter' && !d.on ? threadMajor(d.thread) : null;
      if (major === null) return null;
      const same = viewCircles(g!, d.view).filter(c => Math.abs(c.radius - (d.radius ?? 0)) < 0.01);
      const holes = d.counted ? same : same.filter(c => Math.hypot(...c.center.map((n, i) => n - d.a[i])) < 0.01);
      return holes.map((hole, i) => {
        if (frame.kind === d.view) {
          // a hole modelled at the nominal size shows the core diameter inside it instead
          const r = major / 2 > hole.radius + 0.01 ? major / 2 : hole.radius * 0.85;
          return <path key={`${d.id}-${i}`} data-thread d={threadArc(map(project(frame.kind, hole.center)), r * frame.scale)} strokeWidth={0.25} />;
        }
        return hidden && threadSides(g!, frame.kind, hole.center, hole.radius, major).map(([from, to], j) =>
          <path key={`${d.id}-${i}-${j}`} data-thread d={`M${map(from)}L${map(to)}`} strokeWidth={0.18} strokeDasharray="2.5 1.2" />);
      });
    });
  };

  /** Lines, centre marks and centre lines of a whole-part view, placed by `frame`. */
  const partLines = (frame: Frame, hidden: boolean) => {
    const map = mapper(frame);
    const lines = g!.views[frame.kind];
    const circles = frame.kind === 'iso' ? [] : viewCircles(g!, frame.kind);
    return (
      <>
        <path d={path(lines.visible, map)} strokeWidth={0.5} />
        {hidden && <path d={path(lines.hidden, map)} strokeWidth={0.25} strokeDasharray="2.5 1.2" />}
        {circles.map((circle, i) => {
          const [x, y] = map(project(frame.kind, circle.center));
          const r = circle.radius * frame.scale + 2;
          return <path key={i} d={`M${x - r} ${y}H${x + r}M${x} ${y - r}V${y + r}`} strokeWidth={0.25} strokeDasharray="5 1 1 1" />;
        })}
        {threads(frame, hidden)}
        {frame.kind !== 'iso' && axisLines(g!, frame.kind).map(([from, to], i) => {
          const [x1, y1] = map(from), [x2, y2] = map(to);
          const length = Math.hypot(x2 - x1, y2 - y1) || 1;
          const ex = ((x2 - x1) / length) * 2, ey = ((y2 - y1) / length) * 2;
          return <path key={`axis${i}`} d={`M${x1 - ex} ${y1 - ey}L${x2 + ex} ${y2 + ey}`} strokeWidth={0.25} strokeDasharray="5 1 1 1" />;
        })}
      </>
    );
  };

  const renderFrame = (frame: Frame) => {
    const map = mapper(frame);
    const [a, b, c, d] = frame.bounds;
    const [left, top] = map([a, d]), [right, bottom] = map([c, b]);
    const { section, cut, detail } = frame;
    const view = drawing.views.find(v => v.kind === frame.key);
    const clip = `detail-${frame.key}`, hatch = `hatch-${frame.key}`;
    const title = section ? `${frame.key}-${frame.key}` : detail ? `${frame.key} (${scaleLabel(detail.scale)})` : null;
    return (
      <g key={frame.key} data-view={frame.key}>
        <rect x={left} y={top} width={right - left} height={bottom - top} fill="transparent"
          style={{ cursor: mode ? 'crosshair' : 'move' }}
          onPointerDown={e => mode === 'section' || mode === 'detail' ? (stepping ? undefined : useTool(e, frame)) : startDrag(e, { view: frame.key })} />
        <g pointerEvents="none" fill="none" stroke={selected.view === frame.key && title ? '#2563eb' : '#000'} strokeLinecap="round">
          {view && partLines(frame, view.hidden)}
          {cut && cut.faces.length > 0 && (
            <>
              <pattern id={hatch} width={2.5} height={2.5} patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
                <path d="M0 0V2.5" stroke="#000" strokeWidth={0.4} />
              </pattern>
              <path data-hatch d={cut.faces.map(loops => path(loops, map).replace(/(?<!^)M/g, 'ZM') + 'Z').join('')}
                fill={`url(#${hatch})`} fillRule="evenodd" stroke="none" />
              <path d={path(cut.lines.visible, map)} strokeWidth={0.5} />
            </>
          )}
          {detail && (
            <>
              <clipPath id={clip}><circle cx={frame.x} cy={frame.y} r={detail.radius * detail.scale} /></clipPath>
              <g clipPath={`url(#${clip})`}>{partLines(frame, true)}</g>
              <circle cx={frame.x} cy={frame.y} r={detail.radius * detail.scale} strokeWidth={0.25} />
            </>
          )}
        </g>
        {cut && cut.faces.length === 0 && <text x={frame.x} y={frame.y} textAnchor="middle" fontSize={3.5} fill="#dc2626">{dt('drawing.emptySection')}</text>}
        {title && <text x={frame.x} y={bottom + 7} textAnchor="middle" fontSize={4.5} pointerEvents="none">{title}</text>}
      </g>
    );
  };

  /** A free note: text with an optional arrow to the thing it explains. */
  const renderCallout = (note: Callout) => {
    const color = selected.note === note.id ? '#2563eb' : '#000';
    const grab = (children: React.ReactNode) => (
      <g key={note.id} data-callout={note.id} style={{ cursor: 'move' }} onPointerDown={e => startDrag(e, { note: note.id })}>{children}</g>
    );
    const cells = (texts: { text: string; x: number; y: number }[]) =>
      texts.map((c, i) => <text key={i} x={c.x} y={c.y} textAnchor="middle" fontSize={3.5} fill={color}>{c.text}</text>);
    if (note.datum && note.tip) {
      const mark = datumMark(note.text, note.tip, [note.x, note.y]);
      return grab(<>
        <rect x={note.x - CELL / 2} y={note.y - CELL / 2} width={CELL} height={CELL} fill="transparent" />
        <path d={mark.path} fill="none" stroke={color} strokeWidth={0.25} />
        <path d={mark.triangle} fill={color} />
        {cells(mark.texts)}
      </>);
    }
    if (note.gdt) {
      const frame = controlFrame(note.gdt, note.text, [note.x, note.y]);
      // the leader leaves the frame on the side that faces the part
      const from: P2 = note.tip && note.tip[0] > note.x + frame.width / 2 ? [note.x + frame.width, note.y] : [note.x, note.y];
      const length = note.tip ? Math.hypot(note.tip[0] - from[0], note.tip[1] - from[1]) || 1 : 1;
      return grab(<>
        <rect x={note.x} y={note.y - CELL / 2} width={frame.width} height={CELL} fill="transparent" />
        <path d={frame.path} fill="none" stroke={color} strokeWidth={0.25} />
        {note.tip && <path d={`M${from}L${note.tip}`} fill="none" stroke={color} strokeWidth={0.25} />}
        {note.tip && <path d={arrow(note.tip, [(note.tip[0] - from[0]) / length, (note.tip[1] - from[1]) / length])} fill={color} />}
        {cells(frame.texts)}
      </>);
    }
    if (note.finish) {
      const right = note.x + 4.33, width = note.text.length * 2 + 1;
      return (
        <g key={note.id} data-callout={note.id} style={{ cursor: 'move' }} onPointerDown={e => startDrag(e, { note: note.id })}>
          <rect x={note.x - 2.5} y={note.y - 11.5} width={width + 8} height={12} fill="transparent" />
          <path d={`${finishSymbol(note.finish, [note.x, note.y])}M${right} ${note.y - 7.5}H${right + width}`} fill="none" stroke={color} strokeWidth={0.35} />
          <text x={right + 0.5} y={note.y - 8.5} fontSize={3.5} fill={color}>{note.text}</text>
        </g>
      );
    }
    const left = !note.tip || note.tip[0] >= note.x; // text sits to the left of the point it explains
    const width = note.text.length * 2 + 2;
    const shelf = left ? [note.x - width, note.x] : [note.x, note.x + width];
    const from: P2 = [left ? note.x : note.x, note.y + 1];
    const dir: P2 | null = note.tip ? (() => { const l = Math.hypot(note.tip[0] - from[0], note.tip[1] - from[1]) || 1; return [(note.tip[0] - from[0]) / l, (note.tip[1] - from[1]) / l]; })() : null;
    return (
      <g key={note.id} data-callout={note.id} style={{ cursor: 'move' }} onPointerDown={e => startDrag(e, { note: note.id })}>
        <rect x={shelf[0] - 1} y={note.y - 4.5} width={width + 2} height={6.5} fill="transparent" />
        <path d={`M${shelf[0]} ${note.y + 1}H${shelf[1]}${note.tip ? `L${note.tip}` : ''}`} fill="none" stroke={color} strokeWidth={0.25} />
        {note.tip && dir && <path d={arrow(note.tip, dir)} fill={color} />}
        <text x={shelf[0] + 0.5} y={note.y - 0.5} fontSize={3.5} fill={color}>{note.text}</text>
      </g>
    );
  };

  /** The cutting line with its arrows, on the view it was drawn in. */
  const renderCut = (section: Section) => {
    const parent = frameOf(section.parent);
    if (!parent) return null;
    const at = moving?.letter === section.letter ? moving.at : section.at;
    const map = mapper(parent);
    const onPaper = (depth: number, along?: number) => {
      const point: P3 = [0, 0, 0];
      point[section.axis] = depth;
      if (along !== undefined) point[section.steps!.along] = along;
      return map(project(section.parent, point));
    };
    const horizontal = cutAxis(section.parent, 'horizontal') === section.axis;
    const [a, b, c, d] = parent.bounds;
    const [left, top] = map([a, d]), [right, bottom] = map([c, b]);
    // the line's two ends, each at the depth of the span it belongs to
    const depths = [at, ...(section.steps?.rest.map(r => r[1]) ?? [])];
    const jogs = section.steps?.rest.map(([from], i) => [onPaper(depths[i], from), onPaper(depths[i + 1], from)]) ?? [];
    const end = (depth: number, where: number): P2 => (horizontal ? [where, onPaper(depth)[1]] : [onPaper(depth)[0], where]);
    let ends: P2[] = horizontal ? [end(at, left - 5), end(depths[depths.length - 1], right + 5)] : [end(at, top - 5), end(depths[depths.length - 1], bottom + 5)];
    // along the model axis may run against the paper: then the first span is at the far end
    const reversed = jogs.length > 0 && (() => { const [p, q] = [onPaper(at, 0), onPaper(at, 1)]; return horizontal ? q[0] < p[0] : q[1] < p[1]; })();
    if (reversed) ends = horizontal ? [end(at, right + 5), end(depths[depths.length - 1], left - 5)] : [end(at, bottom + 5), end(depths[depths.length - 1], top - 5)];
    const [du, dv] = arrowDirection(section);
    const dir: P2 = [du, -dv];
    const line = `M${ends[0]}${jogs.map(([p, q]) => `L${p}L${q}`).join('')}L${ends[1]}`;
    return (
      <g key={section.letter} data-cut={section.letter} style={{ cursor: section.steps ? 'default' : horizontal ? 'ns-resize' : 'ew-resize' }}
        onPointerDown={e => { if (!section.steps) startDrag(e, { cut: section.letter }); }}>
        <path d={line} fill="none" stroke="transparent" strokeWidth={3} />
        <path d={line} fill="none" stroke="#000" strokeWidth={0.25} strokeDasharray="7 1.5 1 1.5" />
        {jogs.map(([p, q], i) => {
          // ISO 128: thick strokes where the line changes direction
          const length = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1;
          const u: P2 = [(q[0] - p[0]) / length * 2, (q[1] - p[1]) / length * 2];
          const v: P2 = horizontal ? [2, 0] : [0, 2];
          const way = reversed ? -1 : 1;
          return <path key={i} fill="none" stroke="#000" strokeWidth={0.5}
            d={`M${p[0] - v[0] * way} ${p[1] - v[1] * way}L${p}L${p[0] + u[0]} ${p[1] + u[1]}M${q[0] - u[0]} ${q[1] - u[1]}L${q}L${q[0] + v[0] * way} ${q[1] + v[1] * way}`} />;
        })}
        {ends.map(([x, y], i) => {
          const tip: P2 = [x + dir[0] * 5, y + dir[1] * 5];
          return (
            <g key={i}>
              <path d={`M${x} ${y}L${tip}`} stroke="#000" strokeWidth={0.5} />
              <path d={arrow(tip, dir)} />
              <text x={x - dir[0] * 4} y={y - dir[1] * 4 + 1.5} textAnchor="middle" fontSize={4.5}>{section.letter}</text>
            </g>
          );
        })}
      </g>
    );
  };

  /** The circle of a detail on the view it enlarges. */
  const renderRing = (detail: Detail) => {
    const parent = frameOf(detail.view);
    if (!parent) return null;
    const [x, y] = mapper(parent)(project(detail.view, detail.center));
    const r = detail.radius * parent.scale;
    return (
      <g key={detail.letter} pointerEvents="none">
        <circle cx={x} cy={y} r={r} fill="none" stroke="#000" strokeWidth={0.25} />
        <text x={x + r * 0.75 + 1} y={y - r * 0.75 - 1} fontSize={4.5}>{detail.letter}</text>
      </g>
    );
  };

  const pickEdge = (frame: Frame, from: P3, to: P3) => {
    if (!picked?.edge) { setPicked({ frame: frame.key, a: from, b: to, edge: true }); return; }
    const flat = (p: P3) => project(frame.kind, p);
    const parallel = angleAt(flat(picked.a), flat(picked.b!), flat(from), flat(to)) === null;
    // two pieces of one line have no distance or angle between them
    if (parallel && Math.hypot(...foot(flat(from), flat(picked.a), flat(picked.b!)).map((n, i) => n - flat(from)[i])) < 0.01) return;
    setPicked({ ...picked, second: parallel ? 'distance' : 'angle', c: from, d: parallel ? undefined : to, cursor: undefined });
  };

  /** Clickable edges, circles and points while the dimension tool is picking. */
  const snaps = (frame: Frame) => {
    const placing = !!picked && (!!picked.b || picked.radius !== undefined);
    // while an edge follows the cursor, other edges of the same view can still be picked
    const edgesOnly = placing && !!picked!.edge && !picked!.second && picked!.frame === frame.key;
    if ((mode !== 'dimension' && !stepping) || (stepping && frame.key !== frame.kind) || (placing && !edgesOnly) || frame.kind === 'iso' || !frame.g) return null;
    const map = mapper(frame);
    const inside = (point: P3) => {
      if (!frame.detail) return true;
      const [u, v] = project(frame.kind, point), [cu, cv] = project(frame.kind, frame.detail.center);
      return Math.hypot(u - cu, v - cv) <= frame.detail.radius;
    };
    const spot = ([u, v]: P2) => `${u.toFixed(2)} ${v.toFixed(2)}`;
    const corners = new Map<string, P3>();
    for (const point of [...frame.g.points, ...frame.g.circles.map(c => c.center)].filter(inside)) {
      const key = spot(project(frame.kind, point));
      if (!corners.has(key)) corners.set(key, point);
    }
    const drawn = frame.section ? frame.cut?.lines.visible ?? [] : frame.g.views[frame.kind].visible;
    return (
      <>
        {!stepping && series === 'single' && drawn.filter(line => line.length === 2).map((line, i) => {
          const from = corners.get(spot(line[0])), to = corners.get(spot(line[1]));
          if (!from || !to || from === to) return null;
          const [x1, y1] = map(line[0]), [x2, y2] = map(line[1]);
          return <path key={`e${i}`} data-edge={frame.key} className="no-print hover:opacity-100 opacity-0" d={`M${x1} ${y1}L${x2} ${y2}`}
            stroke="#2563eb" strokeWidth={1.8} style={{ cursor: 'pointer' }} onClick={() => pickEdge(frame, from, to)} />;
        })}
        {!stepping && series === 'single' && !edgesOnly && viewCircles(frame.g, frame.kind).filter(c => inside(c.center)).map((circle, i) => {
          const [x, y] = map(project(frame.kind, circle.center));
          return <circle key={`c${i}`} data-circle={frame.key} className="no-print" cx={x} cy={y} r={circle.radius * frame.scale}
            fill="none" pointerEvents="stroke" stroke="#2563eb" strokeOpacity={0.5} strokeWidth={1.8} style={{ cursor: 'pointer' }}
            onClick={() => setPicked({ frame: frame.key, a: circle.center, radius: circle.radius })} />;
        })}
        {!stepping && series === 'single' && !edgesOnly && viewArcs(frame.g, frame.kind).filter(c => inside(c.center)).map((arc, i) => {
          const d = arcLines(frame, arc.center, arc.radius);
          return d.length > 0 && <path key={`a${i}`} data-arc={frame.key} className="no-print" d={path(d, map)} fill="none"
            pointerEvents="stroke" stroke="#2563eb" strokeOpacity={0.5} strokeWidth={1.8} style={{ cursor: 'pointer' }}
            onClick={() => setPicked({ frame: frame.key, a: arc.center, radius: arc.radius, arc: true })} />;
        })}
        {!edgesOnly && [...corners].map(([key, point]) => {
          const [x, y] = map(project(frame.kind, point));
          return <circle key={key} data-snap={frame.key} className="no-print" cx={x} cy={y} r={1.3} style={{ cursor: 'pointer' }}
            fill={picked?.frame === frame.key && picked.a === point || through?.points.includes(point) ? '#2563eb' : '#ffffff'} stroke="#2563eb" strokeWidth={0.35}
            onClick={() => pickPoint(frame, point)} />;
        })}
      </>
    );
  };

  const toolButton = (kind: Exclude<Mode, null>, Icon: typeof Ruler) => (
    <RibbonButton icon={Icon} text={t(`drawing.tool.${kind}`)} active={mode === kind}
      title={kind === 'dimension' ? `${t('drawing.tool.dimension')} (D)` : t(`drawing.tool.${kind}`)}
      label={t(`drawing.tool.${kind}`)}
      onClick={() => { setMode(mode === kind ? null : kind); setPicked(null); setNoteTip(null); setRun(null); setThrough(null); }} />
  );
  const message = !model ? t('drawing.missing') : failed ? t('drawing.failed') : !g ? t('models3d.loading') : null;
  const selectedNote = drawing.callouts?.find(c => c.id === selected.note);
  const edited = drawing.dimensions.find(d => d.id === selected.dimension);
  const labelOf = (d: Dimension) => {
    const frame = frameOf(d.on ?? d.view);
    return frame?.g ? dimensionLabel({ ...d, text: undefined, prefix: undefined, suffix: undefined, thread: undefined, depth: undefined, fit: undefined }, frame.g) : null;
  };
  const editDimension = (change: Partial<Dimension>) =>
    onChange({ ...drawing, dimensions: drawing.dimensions.map(d => d.id === selected.dimension ? { ...d, ...change } : d) });
  const view = drawing.views.find(v => v.kind === selected.view);
  const detail = drawing.details?.find(d => d.letter === selected.view);

  return (
    <>
      <svg ref={svg} className="absolute left-0 top-0" width={width} height={height} viewBox={`0 0 ${paper[0]} ${paper[1]}`}
        style={{ fontFamily: "'Geist Sans', sans-serif" }}
        onMouseDown={e => { if (e.button === 0) e.stopPropagation(); }}
        onPointerMove={onPointerMove} onPointerUp={onPointerUp}
        onPointerCancel={() => { drag.current = null; setStroke(null); setMoving(null); }}>
        {g && model && (
          <>
            {frames.map(renderFrame)}
            {drawing.flat && flat && (
              <FlatPatternView flat={flat} {...drawing.flat} scale={drawing.scale} title={dt('drawing.flatPattern.title')}
                color={selected.view === 'flat' ? '#2563eb' : '#000'} onPointerDown={e => startDrag(e, { view: 'flat' })} />
            )}
            {drawing.flat && flat === null && (
              <text data-flat x={drawing.flat.x} y={drawing.flat.y} textAnchor="middle" fontSize={4} fill="#dc2626"
                style={{ cursor: 'move' }} onPointerDown={e => startDrag(e, { view: 'flat' })}>{dt('drawing.flatPattern.none')}</text>
            )}
            {drawing.exploded && (
              <ExplodedView drawing={drawing} parts={parts ?? []} whole={g} geometries={geometries} failed={partsFailed}
                paper={paper} onChange={onChange} onCheckpoint={onCheckpoint} enabled={!mode} />
            )}
            {/* with a tool on, clicks go through to the view underneath */}
            <g pointerEvents={mode ? 'none' : undefined}>
              {cuts.map(renderCut)}
              {(drawing.details ?? []).map(renderRing)}
              {drawing.dimensions.map(renderDimension)}
            </g>
            {stroke && (mode === 'detail'
              ? <circle className="no-print" cx={stroke.from[0]} cy={stroke.from[1]} r={Math.hypot(stroke.to[0] - stroke.from[0], stroke.to[1] - stroke.from[1])} fill="none" stroke="#2563eb" strokeWidth={0.35} />
              : <path className="no-print" d={`M${stroke.from}L${stroke.to}`} stroke="#2563eb" strokeWidth={0.5} />)}
            {picked && (picked.b || picked.radius !== undefined) && (
              <g className="no-print">
                <g pointerEvents="none">{draft(picked.cursor) && renderDimension(draft(picked.cursor)!)}</g>
                <rect data-place width={paper[0]} height={paper[1]} fill="transparent" style={{ cursor: 'crosshair' }} onPointerDown={place} />
              </g>
            )}
            {stepping && through && through.points.length > 1 && (() => {
              const frame = frameOf(through.frame)!;
              const { axis, at, steps } = steppedSection(frame, through.points);
              const point = (depth: number, along: number) => {
                const p: P3 = [0, 0, 0];
                p[axis] = depth;
                p[steps?.along ?? cutAxis(frame.kind as FlatView, cutAxis(frame.kind as FlatView, 'horizontal') === axis ? 'vertical' : 'horizontal')] = along;
                return mapper(frame)(project(frame.kind, p));
              };
              const along = steps?.along ?? cutAxis(frame.kind as FlatView, cutAxis(frame.kind as FlatView, 'horizontal') === axis ? 'vertical' : 'horizontal');
              const places = through.points.map(p => p[along]);
              const depths = [at, ...(steps?.rest.map(r => r[1]) ?? [])];
              const path = [point(at, Math.min(...places)), ...(steps?.rest.flatMap(([from], i) => [point(depths[i], from), point(depths[i + 1], from)]) ?? []), point(depths[depths.length - 1], Math.max(...places))];
              return <path className="no-print" d={`M${path.join('L')}`} fill="none" stroke="#2563eb" strokeWidth={0.5} pointerEvents="none" />;
            })()}
            {frames.map(f => <g key={f.key}>{snaps(f)}</g>)}
            {(drawing.callouts ?? []).map(renderCallout)}
            {mode === 'finish' && (
              <rect data-finish-place className="no-print" width={paper[0]} height={paper[1]} fill="transparent" style={{ cursor: 'crosshair' }} onPointerDown={placeFinish} />
            )}
            {mode && TWO_CLICK.includes(mode) && (
              <g className="no-print">
                {noteTip && <circle cx={noteTip[0]} cy={noteTip[1]} r={1} fill="#2563eb" pointerEvents="none" />}
                <rect data-note-place width={paper[0]} height={paper[1]} fill="transparent" style={{ cursor: 'crosshair' }} onPointerDown={placeNote} />
              </g>
            )}
          </>
        )}
        {drawing.material && g && g.volume > 0 && (
          <text x={14} y={paper[1] - 13} fontSize={3} fill="#000">
            {t('drawing.material.label')}: {t(`drawing.material.${drawing.material.id}`)} · {t('drawing.mass')}: {Number(massKg(g.volume, drawing.material.density).toFixed(3))} {t('drawing.kg')}
          </text>
        )}
        <text x={14} y={paper[1] - 9} fontSize={3} fill="#000">
          {dt('drawing.projection')}: {dt(projection === 'third' ? 'drawing.thirdAngle' : 'drawing.firstAngle')}
        </text>
        {message && <text x={paper[0] / 2} y={paper[1] / 3} textAnchor="middle" fontSize={6} fill="#dc2626">{message}</text>}
      </svg>
      <InRibbon>
        <div data-testid="drawing-tools" className="contents">
          {!drawing.exploded && (
            <RibbonGroup name={t('ribbon.dimension')} order={GROUP.dimension}>
              {toolButton('dimension', Ruler)}
              <select aria-label={t('drawing.series.label')} className="self-center rounded border border-border bg-background px-1 py-1 text-xs"
                value={series} onChange={e => { setSeries(e.target.value as Series | 'single'); setMode('dimension'); setPicked(null); setRun(null); }}>
                {(['single', 'chain', 'baseline', 'ordinate'] as const).map(k => <option key={k} value={k}>{t(`drawing.series.${k}`)}</option>)}
              </select>
              {toolButton('note', StickyNote)}
              {toolButton('finish', CheckCheck)}
              {toolButton('datum', Triangle)}
              {toolButton('gdt', FrameIcon)}
            </RibbonGroup>
          )}
          <RibbonGroup name={t('ribbon.view')} order={GROUP.view}>
            {drawing.exploded ? toolButton('note', StickyNote) : (
              <>
                {toolButton('section', Scissors)}
                <RibbonButton icon={SquareSplitHorizontal} text={t('drawing.halfShort')} label={t('drawing.halfSection')} title={t('drawing.halfSection')} active={half} disabled={mode !== 'section'} onClick={() => { setHalf(h => !h); setStepped(false); setThrough(null); }} />
                <RibbonButton icon={Waypoints} text={t('drawing.steppedShort')} label={t('drawing.steppedSection')} title={t('drawing.steppedSection')} active={stepped} disabled={mode !== 'section'} onClick={() => { setStepped(v => !v); setHalf(false); setThrough(null); }} />
                {toolButton('detail', ZoomIn)}
                <RibbonButton icon={Unfold} text={t('drawing.flatPattern.button')} active={!!drawing.flat} disabled={!g} onClick={toggleFlat} />
              </>
            )}
            <RibbonButton icon={Eye} text={t('drawing.hiddenLines')} active={!!view?.hidden} disabled={!view}
              onClick={() => {
                onCheckpoint();
                onChange({ ...drawing, views: drawing.views.map(v => v.kind === view!.kind ? { ...v, hidden: !v.hidden } : v) });
              }} />
          </RibbonGroup>
          <RibbonGroup name={t('ribbon.sheet')} order={GROUP.sheet}>
            {/* two rows: one row of selects pushed the ribbon onto a second line at 1280 px */}
            <div className="grid h-full grid-cols-2 content-center gap-0.5">
              <select aria-label={t('drawing.scale')} className="rounded border border-border bg-background px-1 py-0 text-[11px]"
                value={drawing.scale} onChange={e => { onCheckpoint(); onChange({ ...drawing, scale: Number(e.target.value) }); }}>
                {SCALES.map(s => <option key={s} value={s}>{scaleLabel(s)}</option>)}
              </select>
              <select aria-label={t('drawing.projection')} className="rounded border border-border bg-background px-1 py-0 text-[11px]"
                value={projection}
                onChange={e => { onCheckpoint(); onProjectionChange(e.target.value as 'first' | 'third'); }}>
                <option value="first">{t('drawing.firstAngle')}</option>
                <option value="third">{t('drawing.thirdAngle')}</option>
              </select>
              {detail && (
                <select aria-label={t('drawing.detailScale')} className="rounded border border-border bg-background px-1 py-0 text-[11px]"
                  value={detail.scale}
                  onChange={e => {
                    onCheckpoint();
                    onChange({ ...drawing, details: drawing.details!.map(d => d.letter === detail.letter ? { ...d, scale: Number(e.target.value) } : d) });
                  }}>
                  {SCALES.map(s => <option key={s} value={s}>{scaleLabel(s)}</option>)}
                </select>
              )}
              <select aria-label={t('drawing.material.label')} className="col-span-full w-0 min-w-full rounded border border-border bg-background px-1 py-0 text-[11px]"
                value={drawing.material?.id ?? ''}
                onChange={e => {
                  const found = MATERIALS.find(m => m.id === e.target.value);
                  onCheckpoint();
                  onChange({ ...drawing, material: found ? { id: found.id, density: found.density } : undefined });
                }}>
                <option value="">{t('drawing.material.none')}</option>
                {MATERIALS.map(m => <option key={m.id} value={m.id}>{t(`drawing.material.${m.id}`)}</option>)}
              </select>
            </div>
          </RibbonGroup>
          <RibbonGroup name={t('ribbon.cad')} order={GROUP.output}>
            <RibbonButton icon={FileDown} text={t('drawing.dxf')} label={t('drawing.dxf')} title={t('drawing.dxfHint')}
            onClick={() => {
              const dxf = writeDxf(svgToEntities(svg.current!, drawing.scale, paper[1]));
              download(dxf, `${model?.name ?? 'drawing'}.dxf`);
            }} />
          </RibbonGroup>
          <div className="fixed bottom-24 left-1/2 z-[120] flex -translate-x-1/2 flex-col items-center gap-1">
          {mode && (
            <span className="rounded-md bg-foreground px-2 py-1 text-xs text-background" role="status">
              {t(`drawing.hint.${TWO_CLICK.includes(mode) ? (noteTip ? 'noteText' : 'noteTip') : stepping ? 'stepped' : mode !== 'dimension' ? mode : running && !picked ? 'next' : !picked ? 'pick' : picked.edge && !picked.second ? 'placeEdge' : picked.b || picked.radius !== undefined ? 'place' : 'second'}`)}
            </span>
          )}
          </div>
        </div>
      </InRibbon>
      {propertiesSlot && (selectedNote || edited || (selected.view === 'flat' && drawing.flat)) && createPortal(
        <PropertiesCard onClose={() => setSelected({})}>
          {selected.view === 'flat' && drawing.flat && (
            <div role="group" aria-label={t('drawing.flatPattern.title')} className="flex flex-col gap-2 p-3 text-xs">
              <label className="flex items-center justify-between gap-2">
                {t('drawing.flatPattern.k')}
                <input type="number" min={0} max={1} step={0.01} defaultValue={drawing.flat.k} onFocus={onCheckpoint}
                  onChange={e => { const k = Number(e.target.value); if (e.target.value && k >= 0 && k <= 1) onChange({ ...drawing, flat: { ...drawing.flat!, k } }); }}
                  className="w-24 rounded border border-input bg-background px-1 py-0.5" />
              </label>
              <button type="button" disabled={!flat} className="rounded border border-border px-2 py-1 hover:bg-accent disabled:opacity-40"
                onClick={() => download(writeDxf(flatEntities(flat!)), `${model?.name ?? 'part'}-flat.dxf`)}>
                {t('drawing.flatPattern.dxf')}
              </button>
            </div>
          )}
          {selectedNote && (
            <div role="group" aria-label={t('drawing.note.title')} className="flex flex-col gap-2 p-3 text-xs">
              {selectedNote.gdt && (() => {
                const change = (next: Partial<Gdt>) => onChange({ ...drawing, callouts: drawing.callouts!.map(c => c.id === selectedNote.id ? { ...c, gdt: { ...selectedNote.gdt!, ...next } } : c) });
                const field = 'w-40 rounded border border-input bg-background px-1 py-0.5';
                return (
                  <>
                    <label className="flex items-center justify-between gap-2">
                      {t('drawing.gdt.symbol')}
                      <select value={selectedNote.gdt!.symbol} className={field} onChange={e => { onCheckpoint(); change({ symbol: e.target.value as Gdt['symbol'] }); }}>
                        {GDT_SYMBOLS.map(s => <option key={s} value={s}>{t(`drawing.gdt.${s}`)}</option>)}
                      </select>
                    </label>
                    <label className="flex items-center justify-between gap-2">
                      {t('drawing.gdt.diameter')}
                      <input type="checkbox" checked={!!selectedNote.gdt!.diameter} onChange={e => { onCheckpoint(); change({ diameter: e.target.checked || undefined }); }} />
                    </label>
                    <label className="flex items-center justify-between gap-2">
                      {t('drawing.gdt.datums')}
                      <input value={selectedNote.gdt!.datums} placeholder="A B C" onFocus={onCheckpoint} onChange={e => change({ datums: e.target.value })} className={field} />
                    </label>
                  </>
                );
              })()}
              {selectedNote.finish && (
                <label className="flex items-center justify-between gap-2">
                  {t('drawing.finish.kind')}
                  <select value={selectedNote.finish} className="rounded border border-input bg-background px-1 py-0.5"
                    onChange={e => { onCheckpoint(); onChange({ ...drawing, callouts: drawing.callouts!.map(c => c.id === selectedNote.id ? { ...c, finish: e.target.value as Finish } : c) }); }}>
                    {(['any', 'machined', 'raw'] as const).map(k => <option key={k} value={k}>{t(`drawing.finish.${k}`)}</option>)}
                  </select>
                </label>
              )}
              <label className="flex items-center justify-between gap-2">
                {t('drawing.note.text')}
                <input autoFocus value={selectedNote.text} onFocus={onCheckpoint}
                  onChange={e => onChange({ ...drawing, callouts: drawing.callouts!.map(c => c.id === selectedNote.id ? { ...c, text: e.target.value } : c) })}
                  className="min-w-0 flex-1 rounded border border-input bg-background px-1 py-0.5" />
              </label>
            </div>
          )}
          {edited && (
            <div role="group" aria-label={t('drawing.edit.title')} className="flex flex-col gap-2 overflow-y-auto p-3 text-xs">
              {([
                ['text', 'text', edited.text ?? ''],
                ['prefix', 'text', edited.prefix ?? ''],
                ['suffix', 'text', edited.suffix ?? ''],
                ...(takesFit(edited) || edited.fit ? [['fit', 'text', edited.fit ?? '']] as const : []),
                ...(edited.kind === 'diameter' ? [['thread', 'text', edited.thread ?? ''], ['depth', 'number', edited.depth ?? '']] as const : []),
              ] as const).map(([field, type, value]) => (
                <label key={field} className="flex items-center justify-between gap-2">
                  {t(`drawing.edit.${field}`)}
                  <input type={type} value={value} step="any" onFocus={onCheckpoint} placeholder={field === 'text' ? labelOf(edited) ?? '' : ''}
                    onChange={e => editDimension({ [field]: type === 'number' ? (e.target.value === '' ? undefined : Number(e.target.value)) : e.target.value || undefined })}
                    className="w-40 rounded border border-input bg-background px-1 py-0.5" />
                </label>
              ))}
              {edited.b && edited.overall === undefined && ['horizontal', 'vertical', 'aligned'].includes(edited.kind) && (
                <label className="flex items-center justify-between gap-2">
                  {t('drawing.edit.chamfer')}
                  <input type="checkbox" checked={!!edited.chamfer} onChange={e => { onCheckpoint(); editDimension({ chamfer: e.target.checked || undefined }); }} />
                </label>
              )}
              {(['upper', 'lower'] as const).map(side => (
                <label key={side} className="flex items-center justify-between gap-2">
                  {t(`drawing.edit.${side}`)}
                  <input type="number" step="any" value={edited.tol?.[side] ?? ''} onFocus={onCheckpoint}
                    onChange={e => {
                      const next = { upper: edited.tol?.upper ?? 0, lower: edited.tol?.lower ?? 0, [side]: Number(e.target.value) };
                      editDimension({ tol: e.target.value === '' && (side === 'upper' ? edited.tol?.lower : edited.tol?.upper) === undefined ? undefined : next });
                    }}
                    className="w-40 rounded border border-input bg-background px-1 py-0.5" />
                </label>
              ))}
              {edited.tol && <button type="button" className="rounded border border-border px-2 py-0.5 hover:bg-accent" onClick={() => editDimension({ tol: undefined })}>×</button>}
            </div>
          )}
        </PropertiesCard>, propertiesSlot)}
    </>
  );
};
