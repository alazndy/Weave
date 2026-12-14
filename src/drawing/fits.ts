/** ISO 286 limit deviations for sizes over 3 up to 400 mm: standard tolerance grade + fundamental deviation. */

// size ranges "up to and including", mm; µm values below follow these
const SIZES = [6, 10, 18, 30, 40, 50, 65, 80, 100, 120, 140, 160, 180, 200, 225, 250, 280, 315, 355, 400];
const per = <T,>(counts: number[], values: T[]) => values.flatMap((v, i) => Array<T>(counts[i]).fill(v));
const main = [1, 1, 1, 1, 2, 2, 2, 3, 3, 2, 2]; // how many of SIZES each row of the IT table covers
const IT: Record<number, number[]> = Object.fromEntries(Object.entries({
  5: [5, 6, 8, 9, 11, 13, 15, 18, 20, 23, 25],
  6: [8, 9, 11, 13, 16, 19, 22, 25, 29, 32, 36],
  7: [12, 15, 18, 21, 25, 30, 35, 40, 46, 52, 57],
  8: [18, 22, 27, 33, 39, 46, 54, 63, 72, 81, 89],
  9: [30, 36, 43, 52, 62, 74, 87, 100, 115, 130, 140],
  10: [48, 58, 70, 84, 100, 120, 140, 160, 185, 210, 230],
  11: [75, 90, 110, 130, 160, 190, 220, 250, 290, 320, 360],
}).map(([grade, values]) => [grade, per(main, values)]));

/** Upper deviation of shafts d…g (holes D…G mirror it). */
const BELOW: Record<string, number[]> = {
  d: per(main, [-30, -40, -50, -65, -80, -100, -120, -145, -170, -190, -210]),
  e: per(main, [-20, -25, -32, -40, -50, -60, -72, -85, -100, -110, -125]),
  f: per(main, [-10, -13, -16, -20, -25, -30, -36, -43, -50, -56, -62]),
  g: per(main, [-4, -5, -6, -7, -9, -10, -12, -14, -15, -17, -18]),
  h: Array(SIZES.length).fill(0),
};
/** Lower deviation of shafts k…r; holes K…R mirror it. */
const ABOVE: Record<string, number[]> = {
  k: per(main, [1, 1, 1, 2, 2, 2, 3, 3, 4, 4, 4]),
  m: per(main, [4, 6, 7, 8, 9, 11, 13, 15, 17, 20, 21]),
  n: per(main, [8, 10, 12, 15, 17, 20, 23, 27, 31, 34, 37]),
  p: per(main, [12, 15, 18, 22, 26, 32, 37, 43, 50, 56, 62]),
  r: [15, 19, 23, 28, 34, 34, 41, 43, 51, 54, 63, 65, 68, 77, 80, 84, 94, 98, 108, 114],
};

/** Deviations in mm for a fit such as `H7` or `g6`, or null when the class or size is not covered. */
export function fitDeviations(nominal: number, code: string): { upper: number; lower: number } | null {
  const match = /^(js|JS|[d-hkmnprD-HKMNPR])(\d{1,2})$/.exec(code.trim());
  const size = Number(nominal.toFixed(4)); // a measured 17.9999999 is 18
  const i = SIZES.findIndex(top => size <= top);
  if (!match || !(size > 3) || i < 0) return null;
  const [, letter, digits] = match;
  const grade = Number(digits);
  const it = IT[grade]?.[i];
  if (it === undefined) return null;
  const hole = letter === letter.toUpperCase();
  const key = letter.toLowerCase();
  const mm = (upper: number, lower: number) => ({ upper: upper / 1000 + 0, lower: lower / 1000 + 0 });

  if (key === 'js') return mm(it / 2, -it / 2);
  if (key in BELOW) {
    const near = BELOW[key][i];
    return hole ? mm(-near + it, -near + 0) : mm(near, near - it);
  }
  const near = ABOVE[key][i];
  if (!hole) {
    const lower = key === 'k' && grade > 7 ? 0 : near;
    return mm(lower + it, lower);
  }
  // holes K…R: finer grades are shifted by the step to the next finer IT grade
  const step = IT[grade - 1] ? it - IT[grade - 1][i] : null;
  const shifted = grade <= (key === 'p' || key === 'r' ? 7 : 8);
  if (shifted && step === null) return null;
  if (key === 'k' && !shifted) return null;
  let upper = shifted ? -near + step! : key === 'n' ? 0 : -near;
  if (key === 'm' && grade === 6 && i >= 16 && i <= 17) upper = -9; // the standard's own exception, 250–315
  return mm(upper, upper - it);
}
