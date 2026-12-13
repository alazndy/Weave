import type { SheetPos } from '../types';

type Size = { w: number; h: number };

/** Project files are untrusted: a position is used only when both numbers are finite. */
export function readPos(v: unknown): SheetPos | undefined {
  const p = v as Partial<SheetPos> | null | undefined;
  return Number.isFinite(p?.right) && Number.isFinite(p?.bottom) ? { right: p!.right!, bottom: p!.bottom! } : undefined;
}

export function clampPos(p: SheetPos, paper: Size, block: Size): SheetPos {
  const clamp = (v: number, max: number) => Math.round(Math.min(Math.max(v, 0), Math.max(max, 0)));
  return { right: clamp(p.right, paper.w - block.w), bottom: clamp(p.bottom, paper.h - block.h) };
}

/** Drags `block` over its sheet; positions are distances to the sheet's bottom-right corner, in sheet px. */
export function dragOnSheet(e: { clientX: number; clientY: number }, block: HTMLElement, start: () => void, move: (p: SheetPos) => void) {
  const paper = block.closest<HTMLElement>('[data-paper]');
  if (!paper) return;
  const sheet = paper.getBoundingClientRect(), r = block.getBoundingClientRect();
  const k = sheet.width / paper.offsetWidth; // canvas zoom
  const from = { right: (sheet.right - r.right) / k, bottom: (sheet.bottom - r.bottom) / k };
  const x0 = e.clientX, y0 = e.clientY;
  start();
  const onMove = (ev: PointerEvent) => move(clampPos(
    { right: from.right - (ev.clientX - x0) / k, bottom: from.bottom - (ev.clientY - y0) / k },
    { w: paper.offsetWidth, h: paper.offsetHeight }, { w: r.width / k, h: r.height / k }));
  const up = () => { window.removeEventListener('pointermove', onMove); window.removeEventListener('pointerup', up); };
  window.addEventListener('pointermove', onMove);
  window.addEventListener('pointerup', up);
}
