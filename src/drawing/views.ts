export type ViewKind = 'front' | 'top' | 'left' | 'iso';
export type P2 = [number, number];
export type P3 = [number, number, number];

const norm = ([x, y, z]: P3): P3 => {
  const l = Math.hypot(x, y, z);
  return [x / l, y / l, z / l];
};
export const cross = (a: P3, b: P3): P3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const dot = (a: P3, b: P3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

const camera = (dir: P3, x: P3) => ({ dir: norm(dir), x: norm(x) });

/** `dir` points from the part to the viewer; `x` is the paper's right. */
export const CAMERAS: Record<ViewKind, { dir: P3; x: P3 }> = {
  front: camera([0, -1, 0], [1, 0, 0]),
  top: camera([0, 0, 1], [1, 0, 0]),
  left: camera([-1, 0, 0], [0, -1, 0]),
  iso: camera([1, -1, 1], [1, 1, 0]),
};

/** Model point to view coordinates (mm, v up); matches OpenCascade's hidden line output. */
export function project(kind: ViewKind, p: P3): P2 {
  const { dir, x } = CAMERAS[kind];
  return [dot(p, x) + 0, dot(p, cross(dir, x)) + 0]; // + 0 turns -0 into 0
}
