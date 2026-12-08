import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import type { PageDrawing, ProjectModel } from '../types';
import { useDocumentT } from '../i18nDocument';
import { useGeometry } from './useGeometry';
import { anchors, axisLines, dimensionLabel, viewCircles, type Dimension } from './dimensions';
import { SCALES, scaleLabel, type DrawingView } from './layout';
import { layoutKey, relayout } from './createDrawing';
import { project, type P2, type P3, type ViewKind } from './views';

export interface DrawingSheetProps {
  drawing: PageDrawing;
  model: ProjectModel | undefined;
  paper: [number, number];
  /** Sheet size in canvas pixels. */
  width: number;
  height: number;
  projection: 'first' | 'third';
  onChange: (drawing: PageDrawing) => void;
  onCheckpoint: () => void;
  onProjectionChange: (projection: 'first' | 'third') => void;
}

type Mode = Dimension['kind'] | null;
type Drag = { start: P2; view?: ViewKind; dimension?: string; origin: PageDrawing; moved: boolean };

const path = (lines: P2[][], map: (p: P2) => P2) =>
  lines.map(line => line.map((p, i) => `${i ? 'L' : 'M'}${map(p).map(n => n.toFixed(3)).join(' ')}`).join('')).join('');

const arrow = ([x, y]: P2, [dx, dy]: P2) =>
  `M${x} ${y}L${x - dx * 2.8 - dy * 0.5} ${y - dy * 2.8 + dx * 0.5}L${x - dx * 2.8 + dy * 0.5} ${y - dy * 2.8 - dx * 0.5}Z`;

export const DrawingSheet: React.FC<DrawingSheetProps> = ({
  drawing, model, paper, width, height, projection, onChange, onCheckpoint, onProjectionChange,
}) => {
  const { t } = useTranslation();
  const dt = useDocumentT();
  const { geometry: g, failed } = useGeometry(model);
  const svg = useRef<SVGSVGElement>(null);
  const drag = useRef<Drag | null>(null);
  const [mode, setMode] = useState<Mode>(null);
  const [first, setFirst] = useState<{ view: ViewKind; point: P3 } | null>(null);
  const [selected, setSelected] = useState<{ view?: ViewKind; dimension?: string }>({});

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).closest('input, textarea, select, [role="dialog"]')) return;
      if (e.key === 'Escape') { setMode(null); setFirst(null); setSelected({}); }
      if ((e.key === 'Delete' || e.key === 'Backspace') && selected.dimension) {
        onCheckpoint();
        onChange({ ...drawing, dimensions: drawing.dimensions.filter(d => d.id !== selected.dimension) });
        setSelected({});
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  // Runs on whichever drawing page is shown (also during PDF export), so every sheet follows the project settings.
  const key = layoutKey(paper, projection);
  useEffect(() => {
    if (g && drawing.laidOutFor !== key) onChange(relayout(drawing, g, paper, projection));
  }, [g, key, drawing.laidOutFor]);

  const toMm = (e: React.PointerEvent): P2 => {
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(svg.current!.getScreenCTM()!.inverse());
    return [p.x, p.y];
  };

  const startDrag = (e: React.PointerEvent, what: { view?: ViewKind; dimension?: string }) => {
    if (e.button !== 0 || mode) return;
    e.stopPropagation();
    setSelected(what);
    drag.current = { ...what, start: toMm(e), origin: drawing, moved: false };
    svg.current!.setPointerCapture(e.pointerId);
  };

  const mapper = (view: DrawingView) => {
    const [a, b, c, d] = g!.views[view.kind].bounds;
    return ([u, v]: P2): P2 => [view.x + (u - (a + c) / 2) * drawing.scale, view.y - (v - (b + d) / 2) * drawing.scale];
  };

  const onPointerMove = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d) return;
    const [x, y] = toMm(e);
    const dx = x - d.start[0], dy = y - d.start[1];
    if (!d.moved) {
      if (Math.hypot(dx, dy) < 1) return;
      d.moved = true;
      onCheckpoint();
    }
    if (d.view) {
      onChange({ ...d.origin, views: d.origin.views.map(v => v.kind === d.view ? { ...v, x: v.x + dx, y: v.y + dy } : v) });
    } else {
      onChange({
        ...d.origin,
        dimensions: d.origin.dimensions.map(dim => {
          if (dim.id !== d.dimension) return dim;
          const step = dim.kind === 'vertical' ? -dx : dim.kind === 'diameter' ? (dx - dy) / Math.SQRT2 : dy;
          return { ...dim, offset: dim.offset + step };
        }),
      });
    }
  };

  const add = (dimension: Omit<Dimension, 'id' | 'offset'>) => {
    onCheckpoint();
    onChange({ ...drawing, dimensions: [...drawing.dimensions, { ...dimension, id: crypto.randomUUID(), offset: 9 }] });
    setFirst(null);
    setMode(null);
  };

  const pick = (view: ViewKind, point: P3) => {
    if (!mode || mode === 'diameter') return;
    if (!first || first.view !== view) setFirst({ view, point });
    else add({ view, kind: mode, a: first.point, b: point });
  };

  const renderDimension = (dim: Dimension) => {
    const view = drawing.views.find(v => v.kind === dim.view);
    if (!view || !g) return null;
    const map = mapper(view);
    const label = dimensionLabel(dim, g);
    const found = anchors(dim, g);
    const color = label === null ? '#dc2626' : selected.dimension === dim.id ? '#2563eb' : '#000';
    const a = map(project(dim.view, found?.a ?? dim.a));
    const b = map(project(dim.view, found?.b ?? dim.b ?? dim.a));
    const text = label ?? dt('drawing.detached');
    let lines = '', heads = '', at: P2, angle = 0;
    if (dim.kind === 'diameter') {
      const r = (found?.radius ?? dim.radius ?? 0) * drawing.scale, k = Math.SQRT1_2;
      const rim: P2 = [a[0] + r * k, a[1] - r * k];
      const end: P2 = [rim[0] + dim.offset * k, rim[1] - dim.offset * k];
      at = [end[0] + 1, end[1] - 1];
      lines = `M${rim[0]} ${rim[1]}L${end[0]} ${end[1]}h${text.length * 2.1 + 1}`;
      heads = arrow(rim, [-k, k]);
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
        const length = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
        n = [(b[1] - a[1]) / length, -(b[0] - a[0]) / length];
        p = [a[0] - n[0] * dim.offset, a[1] - n[1] * dim.offset];
        q = [b[0] - n[0] * dim.offset, b[1] - n[1] * dim.offset];
        lines = `M${a[0]} ${a[1]}L${p[0]} ${p[1]}M${b[0]} ${b[1]}L${q[0]} ${q[1]}`;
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
        <text x={at[0]} y={at[1]} fill={color} fontSize={3.5} textAnchor={dim.kind === 'diameter' ? 'start' : 'middle'}
          transform={angle ? `rotate(${angle} ${at[0]} ${at[1]})` : undefined}>{text}</text>
      </g>
    );
  };

  const renderView = (view: DrawingView) => {
    const map = mapper(view);
    const lines = g!.views[view.kind];
    const [a, b, c, d] = lines.bounds;
    const [left, top] = map([a, d]), [right, bottom] = map([c, b]);
    const circles = view.kind === 'iso' ? [] : viewCircles(g!, view.kind);
    return (
      <g key={view.kind} data-view={view.kind}>
        <rect x={left} y={top} width={right - left} height={bottom - top} fill="transparent"
          style={{ cursor: mode ? 'crosshair' : 'move' }} onPointerDown={e => startDrag(e, { view: view.kind })} />
        <g pointerEvents="none" fill="none" stroke="#000" strokeLinecap="round">
          <path d={path(lines.visible, map)} strokeWidth={0.5} />
          {view.hidden && <path d={path(lines.hidden, map)} strokeWidth={0.25} strokeDasharray="2.5 1.2" />}
          {circles.map((circle, i) => {
            const [x, y] = map(project(view.kind, circle.center));
            const r = circle.radius * drawing.scale + 2;
            return <path key={i} d={`M${x - r} ${y}H${x + r}M${x} ${y - r}V${y + r}`} strokeWidth={0.25} strokeDasharray="5 1 1 1" />;
          })}
          {view.kind !== 'iso' && axisLines(g!, view.kind).map(([from, to], i) => {
            const [x1, y1] = map(from), [x2, y2] = map(to);
            const length = Math.hypot(x2 - x1, y2 - y1) || 1;
            const ex = ((x2 - x1) / length) * 2, ey = ((y2 - y1) / length) * 2;
            return <path key={`axis${i}`} d={`M${x1 - ex} ${y1 - ey}L${x2 + ex} ${y2 + ey}`} strokeWidth={0.25} strokeDasharray="5 1 1 1" />;
          })}
        </g>
      </g>
    );
  };

  const snaps = (view: DrawingView) => {
    if (!mode || view.kind === 'iso') return null;
    const map = mapper(view);
    if (mode === 'diameter') {
      return viewCircles(g!, view.kind).map((circle, i) => {
        const [x, y] = map(project(view.kind, circle.center));
        return <circle key={i} data-snap={view.kind} className="no-print" cx={x} cy={y} r={circle.radius * drawing.scale}
          fill="transparent" stroke="#2563eb" strokeOpacity={0.5} strokeWidth={1.5}
          onClick={() => add({ view: view.kind, kind: 'diameter', a: circle.center, radius: circle.radius })} />;
      });
    }
    const seen = new Set<string>();
    return [...g!.points, ...g!.circles.map(c => c.center)].map((point, i) => {
      const [x, y] = map(project(view.kind, point));
      const key = `${x.toFixed(2)} ${y.toFixed(2)}`;
      if (seen.has(key)) return null;
      seen.add(key);
      const chosen = first?.view === view.kind && first.point === point;
      return <circle key={i} data-snap={view.kind} className="no-print" cx={x} cy={y} r={1.3}
        fill={chosen ? '#2563eb' : '#ffffff'} stroke="#2563eb" strokeWidth={0.35} onClick={() => pick(view.kind, point)} />;
    });
  };

  const message = !model ? t('drawing.missing') : failed ? t('drawing.failed') : !g ? t('models3d.loading') : null;
  const button = (active: boolean) =>
    `rounded border px-2 py-1 text-xs ${active ? 'border-blue-500 bg-blue-500/20' : 'border-border hover:bg-accent'}`;
  const view = drawing.views.find(v => v.kind === selected.view);

  return (
    <>
      <svg ref={svg} className="absolute left-0 top-0" width={width} height={height} viewBox={`0 0 ${paper[0]} ${paper[1]}`}
        style={{ fontFamily: "'Geist Sans', sans-serif" }}
        onMouseDown={e => { if (e.button === 0) e.stopPropagation(); }}
        onPointerMove={onPointerMove} onPointerUp={() => { drag.current = null; }} onPointerCancel={() => { drag.current = null; }}>
        {g && model && (
          <>
            {drawing.views.map(renderView)}
            {drawing.dimensions.map(renderDimension)}
            {drawing.views.map(v => <g key={v.kind}>{snaps(v)}</g>)}
          </>
        )}
        <text x={14} y={paper[1] - 9} fontSize={3} fill="#000">
          {dt('drawing.projection')}: {dt(projection === 'third' ? 'drawing.thirdAngle' : 'drawing.firstAngle')}
        </text>
        {message && <text x={paper[0] / 2} y={paper[1] / 3} textAnchor="middle" fontSize={6} fill="#dc2626">{message}</text>}
      </svg>
      {createPortal(
        <div data-testid="drawing-tools"
          className="fixed bottom-24 left-1/2 z-[120] flex -translate-x-1/2 items-center gap-1 rounded-xl border border-border bg-background p-2 shadow-lg">
          {(['horizontal', 'vertical', 'aligned', 'diameter'] as const).map(kind => (
            <button key={kind} type="button" aria-pressed={mode === kind} className={button(mode === kind)}
              onClick={() => { setMode(mode === kind ? null : kind); setFirst(null); }}>
              {t(`drawing.tool.${kind}`)}
            </button>
          ))}
          <select aria-label={t('drawing.scale')} className="rounded border border-border bg-background px-1 py-1 text-xs"
            value={drawing.scale} onChange={e => { onCheckpoint(); onChange({ ...drawing, scale: Number(e.target.value) }); }}>
            {SCALES.map(s => <option key={s} value={s}>{scaleLabel(s)}</option>)}
          </select>
          <select aria-label={t('drawing.projection')} className="rounded border border-border bg-background px-1 py-1 text-xs"
            value={projection}
            onChange={e => { onCheckpoint(); onProjectionChange(e.target.value as 'first' | 'third'); }}>
            <option value="first">{t('drawing.firstAngle')}</option>
            <option value="third">{t('drawing.thirdAngle')}</option>
          </select>
          <button type="button" className={button(!!view?.hidden)} disabled={!view} aria-pressed={!!view?.hidden}
            onClick={() => {
              onCheckpoint();
              onChange({ ...drawing, views: drawing.views.map(v => v.kind === view!.kind ? { ...v, hidden: !v.hidden } : v) });
            }}>
            {t('drawing.hiddenLines')}
          </button>
        </div>,
        document.body,
      )}
    </>
  );
};
