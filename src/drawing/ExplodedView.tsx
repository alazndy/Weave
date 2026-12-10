import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { PageDrawing } from '../types';
import { useDocumentT } from '../i18nDocument';
import { useExploded } from './useGeometry';
import { balloonAt, moveOffset, movedParts, partBounds, type AssemblyPart } from './exploded';
import { drawingArea } from './createDrawing';
import type { DrawingGeometry } from './geometry';
import type { P2 } from './views';

interface Props {
  drawing: PageDrawing;
  parts: AssemblyPart[];
  /** The whole assembly, and one entry per part; undefined while they are computed. */
  whole: DrawingGeometry | undefined;
  geometries: DrawingGeometry[] | undefined;
  failed: boolean;
  paper: [number, number];
  onChange: (drawing: PageDrawing) => void;
  onCheckpoint: () => void;
  /** Off while a drawing tool is on. */
  enabled: boolean;
}

type Drag = { part?: number; balloon?: string; start: P2; to: P2 };

const COLUMNS = [12, 52, 14]; // number, part, quantity (mm)
const ROW = 5.5;

const toMm = (e: React.PointerEvent): P2 => {
  const svg = (e.currentTarget as SVGElement).ownerSVGElement!;
  const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(svg.getScreenCTM()!.inverse());
  return [p.x, p.y];
};

export const ExplodedView: React.FC<Props> = ({ drawing, parts, whole, geometries, failed, paper, onChange, onCheckpoint, enabled }) => {
  const { t } = useTranslation();
  const dt = useDocumentT();
  const layout = drawing.exploded!;
  const moved = whole && geometries ? movedParts(layout, whole, parts, geometries) : undefined;
  const { lines, busy, failed: linesFailed } = useExploded(moved);
  const [drag, setDrag] = useState<Drag | null>(null);
  const scale = drawing.scale;

  const [a, b, c, d] = whole?.views.iso.bounds ?? [0, 0, 0, 0];
  const map = ([u, v]: P2): P2 => [layout.x + (u - (a + c) / 2) * scale, layout.y - (v - (b + d) / 2) * scale];
  const delta: P2 = drag ? [drag.to[0] - drag.start[0], drag.to[1] - drag.start[1]] : [0, 0];
  const path = (all: P2[][], shift: P2 = [0, 0]) => all.map(line => line.map((p, i) => {
    const [x, y] = map([p[0] + shift[0], p[1] + shift[1]]);
    return `${i ? 'L' : 'M'}${x.toFixed(3)} ${y.toFixed(3)}`;
  }).join('')).join('');

  /** Paper box of each part, from its own bounds and offset. */
  const boxes = (moved ?? []).map((m, i) => {
    const [u0, v0, u1, v1] = partBounds(geometries![i], m.offset);
    const [left, top] = map([u0, v1]), [right, bottom] = map([u1, v0]);
    return { i, left, top, w: right - left, h: bottom - top };
  });

  const start = (e: React.PointerEvent, what: Pick<Drag, 'part' | 'balloon'>) => {
    if (e.button !== 0 || !enabled) return;
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    const at = toMm(e);
    setDrag({ ...what, start: at, to: at });
  };
  const move = (e: React.PointerEvent) => { if (drag) setDrag({ ...drag, to: toMm(e) }); };
  const drop = () => {
    if (drag && Math.hypot(delta[0], delta[1]) >= 1) {
      onCheckpoint();
      if (drag.part !== undefined && moved) {
        const offset = moveOffset(moved[drag.part].offset, delta[0], delta[1], scale);
        onChange({ ...drawing, exploded: { ...layout, offsets: { ...layout.offsets, [parts[drag.part].model.id]: offset } } });
      } else if (drag.balloon !== undefined) {
        const [x, y] = balloonPlace(drag.balloon);
        onChange({ ...drawing, exploded: { ...layout, balloons: { ...layout.balloons, [drag.balloon]: [x, y] } } });
      }
    }
    setDrag(null);
  };
  const handlers = { onPointerMove: move, onPointerUp: drop, onPointerCancel: () => setDrag(null) };

  const rows = parts.reduce<{ no: number; part: string; count: number; first: number }[]>((out, p, i) => {
    const row = out.find(r => r.no === p.no);
    if (row) row.count++;
    else out.push({ no: p.no, part: p.part, count: 1, first: i });
    return out;
  }, []);

  /** The balloon of a part name: where the user put it, or above and right of its first copy; follows the pointer. */
  const balloonPlace = (part: string): [number, number] => {
    const box = boxes[rows.find(r => r.part === part)!.first];
    const [x, y] = balloonAt(layout.balloons, part, [box.left + box.w + 6, box.top - 6]);
    return drag?.balloon === part ? [x + delta[0], y + delta[1]] : [x, y];
  };

  const area = drawingArea(paper);
  const width = COLUMNS[0] + COLUMNS[1] + COLUMNS[2];
  const left = paper[0] - 12 - width, top = area.y + area.h - ROW * (rows.length + 1);
  const columnX = [left, left + COLUMNS[0], left + COLUMNS[0] + COLUMNS[1]];
  const cells = [[dt('drawing.list.no'), dt('drawing.list.part'), dt('drawing.list.qty')], ...rows.map(r => [String(r.no), r.part, String(r.count)])];
  const message = !parts.length ? t('drawing.noParts') : failed || linesFailed ? t('drawing.explodeFailed') : busy || !moved ? t('models3d.loading') : null;

  return (
    <g data-exploded>
      {lines && <path data-exploded-lines d={path(lines)} fill="none" stroke="#000" strokeWidth={0.35} strokeLinecap="round" opacity={busy ? 0.35 : 1} />}
      {drag?.part !== undefined && geometries && moved && (
        <path className="no-print" pointerEvents="none" fill="none" stroke="#2563eb" strokeWidth={0.35}
          d={path(geometries[drag.part].views.iso.visible, (() => {
            const [u, v] = partBounds(geometries[drag.part!], moved[drag.part!].offset);
            const own = geometries[drag.part!].views.iso.bounds;
            return [u - own[0] + delta[0] / scale, v - own[1] - delta[1] / scale] as P2;
          })())} />
      )}
      {/* larger parts first, so a small part on top of a large one can still be grabbed */}
      {[...boxes].sort((p, q) => q.w * q.h - p.w * p.h).map(box => (
        <rect key={parts[box.i].model.id} data-part={parts[box.i].part} x={box.left} y={box.top} width={box.w} height={box.h}
          fill="transparent" style={{ cursor: enabled ? 'move' : undefined }}
          onPointerDown={e => start(e, { part: box.i })} {...handlers} />
      ))}
      {boxes.length > 0 && rows.map(row => {
        const box = boxes[row.first];
        const [x, y] = balloonPlace(row.part);
        const tip: P2 = [box.left + box.w / 2, box.top + box.h / 2];
        const length = Math.hypot(x - tip[0], y - tip[1]) || 1;
        const edge: P2 = [x - ((x - tip[0]) / length) * 4, y - ((y - tip[1]) / length) * 4];
        return (
          <g key={row.part} data-balloon={row.part} style={{ cursor: enabled ? 'move' : undefined }}
            onPointerDown={e => start(e, { balloon: row.part })} {...handlers}>
            {/* only the balloon itself is grabbed: the leader ends in the middle of its part */}
            <path d={`M${tip}L${edge}`} stroke="#000" strokeWidth={0.25} fill="none" pointerEvents="none" />
            <circle cx={tip[0]} cy={tip[1]} r={0.6} fill="#000" stroke="#000" strokeWidth={0.1} pointerEvents="none" />
            <circle cx={x} cy={y} r={4} fill="#fff" stroke="#000" strokeWidth={0.35} />
            <text x={x} y={y + 1.3} textAnchor="middle" fontSize={3.8}>{row.no}</text>
          </g>
        );
      })}
      {rows.length > 0 && (
        <g data-parts-list fontSize={3}>
          <path fill="none" stroke="#000" strokeWidth={0.25} d={
            cells.map((_, i) => `M${left} ${top + i * ROW}h${width}`).join('') + `M${left} ${top + cells.length * ROW}h${width}`
            + [...columnX, left + width].map(x => `M${x} ${top}v${cells.length * ROW}`).join('')} />
          {cells.map((row, i) => row.map((text, k) => (
            <text key={`${i}-${k}`} x={columnX[k] + 1.5} y={top + i * ROW + 3.9} fontWeight={i ? undefined : 600}>
              {text.length > 30 ? `${text.slice(0, 29)}…` : text}
            </text>
          )))}
        </g>
      )}
      {message && <text className="no-print" x={layout.x} y={layout.y} textAnchor="middle" fontSize={4} fill="#dc2626">{message}</text>}
    </g>
  );
};
