import type { P2 } from './views';

export const GDT_SYMBOLS = ['straightness', 'flatness', 'circularity', 'cylindricity', 'lineProfile', 'surfaceProfile',
  'perpendicularity', 'angularity', 'parallelism', 'position', 'concentricity', 'symmetry', 'runout', 'totalRunout'] as const;
export type GdtSymbol = (typeof GDT_SYMBOLS)[number];
export interface Gdt { symbol: GdtSymbol; diameter?: boolean; datums: string }

/** Frame height, paper mm. */
export const CELL = 6;
export interface Cell { text: string; x: number; y: number }

/** The symbol centred at x, y; only absolute commands, so DXF export can split the path at each M. */
function symbolPath(symbol: GdtSymbol, x: number, y: number): string {
  const at = (dx: number, dy: number) => `${x + dx} ${y + dy}`;
  const line = (...points: [number, number][]) => 'M' + points.map(p => at(...p)).join('L');
  const circle = (r: number) => `M${at(-r, 0)}A${r} ${r} 0 1 0 ${at(r, 0)}A${r} ${r} 0 1 0 ${at(-r, 0)}`;
  const arrow = (dx: number) => line([dx - 1, 2], [dx + 1, -2]) + line([dx - 0.1, -1.4], [dx + 1, -2], [dx + 0.9, -0.8]);
  const half = `M${at(-2.2, 1)}A2.2 2.2 0 0 1 ${at(2.2, 1)}`;
  switch (symbol) {
    case 'straightness': return line([-2.2, 0], [2.2, 0]);
    case 'flatness': return line([-2.3, 1.4], [-0.9, -1.4], [2.3, -1.4], [0.9, 1.4], [-2.3, 1.4]);
    case 'circularity': return circle(1.8);
    case 'cylindricity': return circle(1.3) + line([-2.4, 1.8], [-0.6, -2.2]) + line([0.6, 2.2], [2.4, -1.8]);
    case 'lineProfile': return half;
    case 'surfaceProfile': return half + line([-2.2, 1], [2.2, 1]);
    case 'perpendicularity': return line([-2.2, 1.8], [2.2, 1.8]) + line([0, 1.8], [0, -2]);
    case 'angularity': return line([2.2, 1.6], [-2.2, 1.6], [1.4, -1.8]);
    case 'parallelism': return line([-1.8, 2], [0.4, -2]) + line([-0.4, 2], [1.8, -2]);
    case 'position': return circle(1.4) + line([-2.3, 0], [2.3, 0]) + line([0, -2.3], [0, 2.3]);
    case 'concentricity': return circle(1) + circle(2);
    case 'symmetry': return line([-2.2, 0], [2.2, 0]) + line([-1.3, -1.4], [1.3, -1.4]) + line([-1.3, 1.4], [1.3, 1.4]);
    case 'runout': return arrow(0);
    case 'totalRunout': return arrow(-1.2) + arrow(1.2) + line([-2.2, 2], [0.2, 2]);
  }
}

/** A feature control frame whose left side is centred at `[x, y]`. */
export function controlFrame(gdt: Gdt, value: string, [x, y]: P2): { path: string; texts: Cell[]; width: number } {
  const values = [(gdt.diameter ? '⌀' : '') + value, ...gdt.datums.split(/[\s,|]+/).filter(Boolean)];
  let right = x + CELL;
  let path = symbolPath(gdt.symbol, x + CELL / 2, y);
  const texts = values.map(text => {
    const width = Math.max(CELL, text.length * 2.1 + 2);
    path += `M${right} ${y - CELL / 2}V${y + CELL / 2}`;
    right += width;
    return { text, x: right - width / 2, y: y + 1.25 };
  });
  path += `M${x} ${y - CELL / 2}H${right}V${y + CELL / 2}H${x}Z`;
  return { path, texts, width: right - x };
}

/** A datum feature: filled triangle standing on the edge at `tip`, leader, boxed letter at `at`. */
export function datumMark(letter: string, tip: P2, at: P2): { path: string; triangle: string; texts: Cell[] } {
  const length = Math.hypot(at[0] - tip[0], at[1] - tip[1]) || 1;
  const [dx, dy] = [(at[0] - tip[0]) / length, (at[1] - tip[1]) / length];
  const top: P2 = [tip[0] + dx * 2.6, tip[1] + dy * 2.6];
  const triangle = `M${tip[0] - dy * 1.6} ${tip[1] + dx * 1.6}L${tip[0] + dy * 1.6} ${tip[1] - dx * 1.6}L${top[0]} ${top[1]}Z`;
  const edge: P2 = [at[0] - dx * CELL / 2, at[1] - dy * CELL / 2];
  const h = CELL / 2;
  const path = `M${top[0]} ${top[1]}L${edge[0]} ${edge[1]}M${at[0] - h} ${at[1] - h}H${at[0] + h}V${at[1] + h}H${at[0] - h}Z`;
  return { path, triangle, texts: [{ text: letter, x: at[0], y: at[1] + 1.25 }] };
}

export const nextDatum = (used: string[]) =>
  'ABCDEFGHJKLMNPRSTUVWXYZ'.split('').find(l => !used.includes(l)) ?? 'Z';
