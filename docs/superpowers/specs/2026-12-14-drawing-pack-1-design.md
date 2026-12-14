# Drawing pack 1: common annotations

Approved by the user on 2026-12-14. Packages after this one: (2) GD&T, datum surfaces, ordinate/chain dimensions,
stepped section; (3) reusable title block and page template; (4) sheet metal flat patterns (research first).

| Feature | Behaviour | Code |
|---|---|---|
| Fit class | Type `H7`/`g6` on a length or diameter; deviations follow the measured size. Typed deviations win. | `src/drawing/fits.ts` |
| Surface finish | New tool: click the edge, set `Ra` text; any / machined / no machining. Stored as a note with `finish`. | `annotations.ts` |
| Chamfer | A 45° edge dimensioned along itself reads `2×45°`; checkbox for other angles. | `dimensions.ts` |
| Thread | A metric `thread` on a diameter draws the ISO 6410 ¾ circle and side lines. | `annotations.ts` |
| DXF hatch | Section hatching is written as lines on layer `HATCH`. | `dxf.ts` |

## Fit values

`fits.ts` computes: IT grade (ISO 286-1) plus fundamental deviation. Covered: sizes over 3 up to 400 mm,
D–H, JS, K, M, N, P, R, grades 5–11 where the class exists. Outside this it returns nothing.
On 2026-12-14 it was compared with the tables of github.com/parkergreene/isofits (MIT): 1234 values agree,
6 differ, and each of the 6 is an error in that table (E7 315–400, K6 6–10, f6 120–180).
It was not compared with the paid ISO 286-2 document.
