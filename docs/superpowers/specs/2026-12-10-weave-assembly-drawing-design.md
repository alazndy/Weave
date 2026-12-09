# Assembly drawing (delivery B)

## Intent
The user sends an assembly from SolidCraft. Weave must make an assembly drawing from it.
Parts can be pulled apart and placed anywhere. Each part has a number and a row in a parts list.

## Goals
- A button on an assembly group in the 3D models window: "Create assembly drawing".
- One sheet: assembled isometric view, exploded isometric view, balloons, parts list, title block.
- The user drags a part in the exploded view. Hidden lines are removed correctly after the drop.
- The user drags a balloon.
- PDF and DXF export carry all of the above.
- The layout is saved in the project.

## Non-goals
- Dimensions, sections and details on the assembly sheet.
- Moving a part along a 3D axis, or turning a part. A drag moves the part in the view plane only.
- Explode lines (trace lines), subassembly levels, material or part number in the list.
- More than one exploded view or more than one sheet per assembly drawing.

## Approaches
- A: draw each part once as a flat picture and move pictures on paper. Instant, but parts that
  overlap show each other's lines.
- B (chosen by the user): move parts in 3D and run hidden line removal on the whole set. Correct
  drawing. Costs a recompute after each drop. Measured with a 7-face plate: 40 parts, 53 ms.
  Complex parts will take longer; that is not measured.

## Design
- Data: `PageDrawing.exploded?: { assembly: string; x; y; offsets: Record<modelId, P3>;
  balloons: Record<partName, [x, y]> }`. `modelId` stays the whole-assembly model; `views` holds its iso view.
- The part set is not stored. It comes from `groupModels` (src/model3d/assemblies.ts), so a part
  that SolidCraft sends again, or a new part, appears without extra work.
- A part with no stored offset gets an automatic one: (part center - assembly center).
- Worker: one new request. Input: parts (STEP, offset). Output: the lines of the compound (no
  hidden lines) and the 2D bounds of each part.
- Drag: the picture of the dragged part follows the pointer. On drop, the offset changes by
  (paper movement / scale) along the camera's right and up vectors, and the compound is redrawn.
  Moves are undoable like other drawing edits.
- Numbers: one per part name, in `groupModels` row order. One balloon per name, on its first copy.
- Parts list: columns No, Part, Qty. It sits above the title block. Texts use the document language.
- Errors: a missing whole model or a part that fails to project shows a warning on the sheet, and
  export asks before it goes on (same as today's detached dimensions).
- Project files: `isPageDrawing` validates the new field. Old projects do not change.

## Left to the builder
Balloon size, table column widths, automatic placement of the two views, how the dragged picture is drawn.

## Tests
Unit: automatic offsets, paper-to-3D drag mapping, numbering and table rows, validation.
Desktop (tests/desktop-3d.mjs): send the three-file assembly, create the drawing, drag a part,
check the PDF text for the table and the balloon numbers.
