import type React from 'react';
import type { FlatPattern } from './unfold';
import type { DxfEntity } from './dxf';
import type { P2 } from './views';

/** The paper position of a point of the flat pattern, for a view centred at `x, y`. */
const mapperOf = (flat: FlatPattern, x: number, y: number, scale: number) => {
  const [a, b, c, d] = flat.bounds;
  return ([u, v]: P2): P2 => [x + (u - (a + c) / 2) * scale, y - (v - (b + d) / 2) * scale];
};

const n = (v: number) => Number(v.toFixed(2));

/** The flat pattern of a bent sheet, with its bend lines, on the drawing sheet. */
export function FlatPatternView({ flat, x, y, scale, k, title, color, onPointerDown }: {
  flat: FlatPattern; x: number; y: number; scale: number; k: number; title: string; color: string;
  onPointerDown: (e: React.PointerEvent) => void;
}) {
  const map = mapperOf(flat, x, y, scale);
  const [a, b, c, d] = flat.bounds;
  const [w, h] = [(c - a) * scale, (d - b) * scale];
  return (
    <g data-flat style={{ cursor: 'move' }} onPointerDown={onPointerDown}>
      <rect x={x - w / 2} y={y - h / 2} width={w} height={h} fill="transparent" />
      <path fill="none" stroke={color} strokeWidth={0.5} strokeLinecap="round"
        d={[...flat.outline.map(line => `M${line.map(map).join('L')}`), ...flat.circles.map(circle => {
          const [cx, cy] = map(circle.c), r = circle.r * scale;
          return `M${cx - r} ${cy}A${r} ${r} 0 1 0 ${cx + r} ${cy}A${r} ${r} 0 1 0 ${cx - r} ${cy}`;
        })].join('')} />
      {flat.bends.map((bend, i) => {
        const [p, q] = [map(bend.a), map(bend.b)];
        const mid: P2 = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
        let turn = Math.atan2(q[1] - p[1], q[0] - p[0]) * 180 / Math.PI;
        if (turn > 89.9 || turn < -90.1) turn += 180;
        return (
          <g key={i} data-bend>
            <path d={`M${p}L${q}`} fill="none" stroke="#000" strokeWidth={0.25} strokeDasharray="7 1.5 1 1.5" />
            <text x={mid[0]} y={mid[1] - 1} textAnchor="middle" fontSize={2.8} transform={`rotate(${turn} ${mid})`}>
              {bend.up ? '↑' : '↓'} {bend.angle}° R{bend.radius}
            </text>
          </g>
        );
      })}
      <text x={x} y={y + h / 2 + 6} textAnchor="middle" fontSize={3.5}>{title}: t={flat.thickness} · K={k} · {n(c - a)} × {n(d - b)}</text>
    </g>
  );
}

/** The flat pattern alone at true size in mm, for the laser or the punch. */
export function flatEntities(flat: FlatPattern): DxfEntity[] {
  const [x0, y0] = flat.bounds;
  const move = ([u, v]: P2): P2 => [u - x0, v - y0];
  return [
    ...flat.outline.flatMap(line => line.slice(1).map((p, i): DxfEntity => ({ type: 'line', layer: 'VISIBLE', a: move(line[i]), b: move(p) }))),
    ...flat.circles.map((circle): DxfEntity => ({ type: 'circle', layer: 'VISIBLE', c: move(circle.c), r: circle.r })),
    ...flat.bends.map((bend): DxfEntity => ({ type: 'line', layer: 'BEND', a: move(bend.a), b: move(bend.b) })),
  ];
}
