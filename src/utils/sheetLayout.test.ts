import { expect, test } from 'vitest';
import { clampPos, readPos } from './sheetLayout';

test('a position from a project file is used only when it is two finite numbers', () => {
  expect(readPos({ right: 100, bottom: 40 })).toEqual({ right: 100, bottom: 40 });
  for (const bad of [undefined, null, 'x', { right: '1', bottom: 2 }, { right: 1 }, { right: NaN, bottom: 0 }]) expect(readPos(bad)).toBeUndefined();
});

test('a block stays on the sheet', () => {
  expect(clampPos({ right: -50, bottom: 9999 }, { w: 1000, h: 700 }, { w: 300, h: 100 })).toEqual({ right: 0, bottom: 600 });
  expect(clampPos({ right: 10, bottom: 10 }, { w: 200, h: 100 }, { w: 300, h: 300 })).toEqual({ right: 0, bottom: 0 });
});
