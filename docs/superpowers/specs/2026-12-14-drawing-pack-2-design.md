# Drawing pack 2: advanced dimensioning

Approved by the user on 2026-12-14. One commit per part, in this order.

1. **Chain, baseline, ordinate dimensions.** A type list beside the dimension tool. Pick two points, place the first
   dimension, then each further point adds one; Esc ends. Chain and baseline are ordinary linear dimensions;
   ordinate is a new kind that prints the distance from the zero point. Code: `series.ts`.
2. **Datum and GD&T.** Two clicks (on the edge, then where the box goes). Stored as notes with `datum` or `gdt`.
   The 14 ISO 1101 symbols are drawn as paths, so they need no font and reach DXF. Tolerances are not checked
   for sense. Code: `gdt.ts`.
3. **Stepped section.** "Stepped" toggle of the section tool: click the holes to pass through, Enter ends.
   The line steps midway between them. Step edges are not drawn in the section (ISO 128). Not with half section,
   and a stepped line cannot be dragged.
