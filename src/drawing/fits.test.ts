import { describe, it, expect } from 'vitest';
import { fitDeviations } from './fits';

const um = (nominal: number, code: string) => {
  const t = fitDeviations(nominal, code);
  return t && [t.upper * 1000, t.lower * 1000];
};

describe('ISO 286 fits', () => {
  it.each([
    [20, 'H7', [21, 0]], [8, 'H7', [15, 0]], [20, 'g6', [-7, -20]], [20, 'h6', [0, -13]], [20, 'f7', [-20, -41]],
    [20, 'k6', [15, 2]], [20, 'm6', [21, 8]], [20, 'n6', [28, 15]], [20, 'p6', [35, 22]], [60, 'r6', [60, 41]],
    [20, 'js6', [6.5, -6.5]], [20, 'JS7', [10.5, -10.5]], [20, 'K7', [6, -15]], [20, 'M7', [0, -21]], [20, 'N7', [-7, -28]],
    [20, 'P7', [-14, -35]], [20, 'N9', [0, -52]], [20, 'P9', [-22, -74]], [20, 'G7', [28, 7]], [20, 'F8', [53, 20]],
    [20, 'D10', [149, 65]], [20, 'e8', [-40, -73]], [300, 'M6', [-9, -41]],
    // three values the reference table had wrong
    [320, 'E7', [182, 125]], [8, 'K6', [2, -7]], [150, 'f6', [-43, -68]],
  ])('%s %s', (nominal, code, expected) => {
    const got = um(nominal as number, code as string)!;
    expect(got[0]).toBeCloseTo((expected as number[])[0], 6);
    expect(got[1]).toBeCloseTo((expected as number[])[1], 6);
  });
  it('knows nothing outside its range, so the user types the deviations', () => {
    for (const [n, code] of [[2, 'H7'], [500, 'H7'], [20, 'H4'], [20, 'z6'], [20, 'h'], [20, 'H12'], [20, 'K9'], [Number.NaN, 'H7']] as const)
      expect(fitDeviations(n, code)).toBeNull();
  });
  it('takes a size on a range boundary into the lower range', () => {
    expect(um(18, 'H7')).toEqual([18, 0]);
    expect(um(18.001, 'H7')).toEqual([21, 0]);
    expect(um(17.9999999, 'H7')).toEqual(um(18.0000001, 'H7'));
  });
});
