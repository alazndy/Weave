# Sheet metal flat pattern (package 4)

The user asked for it on 2026-12-14. These choices are Claude's, not yet reviewed by the user.

- Input: the STEP model of a drawing page. No change to SolidCraft.
- A sheet is: flat faces joined by cylindrical bends of constant thickness. The skin is found by walking the
  faces that are tangent to each other, starting at the largest flat face.
- Bend allowance = angle × (inner radius + K × thickness). K defaults to 0.44 and can be changed per drawing.
- Output: the flat outline with holes and bend lines (angle, radius, up/down) as a view on the sheet, and a
  1:1 DXF of the flat alone (layers VISIBLE and BEND) for cutting.
- Not covered: sharp bends without a radius, cones, formed features, overlap checks, dimensions on the flat view.
  A part that is not such a sheet gets a message, never a guessed pattern.
