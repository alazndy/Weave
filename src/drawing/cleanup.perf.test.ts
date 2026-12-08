// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { removeCovered } from './cleanup';
import type { P2 } from './views';

const circle = (cx: number, cy: number, r: number): P2[] =>
  Array.from({ length: 49 }, (_, i): P2 => [cx + r * Math.cos((i / 48) * 2 * Math.PI), cy + r * Math.sin((i / 48) * 2 * Math.PI)]);
const grid = (dy: number) => Array.from({ length: 400 }, (_, i) => circle((i % 20) * 10, Math.floor(i / 20) * 10 + dy, 3));

describe('removeCovered on a plate with many holes', () => {
  it('stays fast: 400 holes', () => {
    const started = performance.now();
    const out = removeCovered([...grid(1), ...grid(0)], grid(0));
    expect(performance.now() - started).toBeLessThan(3000);
    expect(out).toHaveLength(400 * 48); // the shifted circles stay, the covered ones go
  }, 120_000);
});
