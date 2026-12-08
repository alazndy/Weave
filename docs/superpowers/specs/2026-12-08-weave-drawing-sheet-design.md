# Manufacturing drawing, delivery 1: design (part 2 of 4)

Date: 2026-12-08. Status: waiting for user approval. Size: project.

## Intent
The user wants technical drawings from SolidCraft models inside Weave, easier and better than Fusion's Drawing
workspace. This delivery gives a usable drawing of a single part: automatic views, basic dimensions, PDF.

## Goals
- "Create drawing" on a model makes a new sheet in the project with front, top, left side, and isometric views.
- Scale and positions are chosen automatically so the views and dimensions fit the paper beside the title block.
- Hidden lines are dashed. Holes and cylinders get centre lines.
- Automatic dimensions: overall width, height, depth (each once) and hole diameters with a count ("2× ⌀8").
- Manual dimensions: pick two points (distance: horizontal, vertical, or aligned) or a circle (diameter).
- Drag views and dimension lines. Delete dimensions. Change scale. Turn hidden lines off per view. Undo works.
- Sending the model again from SolidCraft updates the drawing.
- Vector PDF on desktop, in page order with the other sheets.

## Non-goals (later deliveries)
Section and detail views, tolerances, surface and geometric symbols, DXF, sheet metal flat pattern,
parts list and balloons, assembly drawings, editing the model, angle and radius dimensions.

## Anti-goals (failure even if it works)
- A dimension shows a wrong number, or silently shows an old number after a model update.
- A PDF leaves out views because they were still computing.
- Wiring sheets behave differently.

## Approaches
| Approach | Trade-off |
|---|---|
| **A. A drawing is a page type in the project. Picked by the user.** | Reuses title block, page bar, paper settings, PDF export. Existing page code must tell the two types apart. |
| B. A separate drawing workspace | Leaves wiring code alone, but rebuilds title block, pages, and export. |

## Design
- `Page.drawing?: { modelId, scale, views[], dimensions[] }`. A page with `drawing` has no wiring items.
  `views`: kind (front, top, left, iso), position in paper mm, hidden lines on/off.
  `dimensions`: view, kind (horizontal, vertical, aligned, diameter), anchor points in **model** coordinates, text offset.
- **Projection:** first angle (ISO): top view below the front view, left side view to its right.
  A project setting switches to third angle.
- **Scale:** the largest standard scale that fits (10:1, 5:1, 2:1, 1:1, 1:2, 1:5, 1:10, 1:20, 1:50, 1:100).
  The title block of a drawing page shows this scale.
- **Geometry:** the 3D worker computes lines per view from the exact model. Cached in memory, not saved.
  Remove hidden segments that lie under visible ones.
- **Rendering:** SVG inside the existing sheet area, black on white, ISO line widths (0.5 mm visible, 0.25 mm other).
  Text follows the document language.
- **Dimension values** come from model coordinates, never from screen or paper distances.
- Wiring tools, parts table, and pin map do not apply on drawing pages; hide or skip them there.

## Safety rules
- After a model update, a dimension whose anchor no longer exists turns red and says "detached".
  PDF export warns and asks before it continues.
- A deleted model leaves the sheet with a clear "model missing" message. Deleting a used model says so first.
- PDF and image export wait for all geometry. If it fails, the export stops with an error.

## Step 0: prove it before building
On three SolidCraft exports (plate with holes, bracket with fillets, a part with an angled face):
1. Visible and hidden lines are complete, and cleanup removes the doubles.
2. Circle centres and diameters, and snap points, can be read from the exact model in each view.
3. Time per sheet, recorded.
Report to the user. Stop if 1 or 2 fails.

## Constraints and risks
- Older Weave versions open a drawing page as an empty wiring page and may drop it on save (not tested).
- Automatic dimensions will not be a complete manufacturing set. The user adds the rest.
- Browser PDF stays raster, as today.

## Done means
Send a bracket from SolidCraft, press "Create drawing", get a sheet with four views and the automatic dimensions,
add one dimension, export a PDF. Change the part, send again: the drawing and its numbers update.

## Tests
Unit: scale choice, view layout, dimension values, anchor matching, line cleanup.
Browser: create, drag, add and delete a dimension, undo, save and reopen, detached dimension.
Desktop: vector PDF of a drawing page.

## Left to the builder
Snap radius, dimension arrow style (ISO 129 look), message format with the worker, layout margins.
