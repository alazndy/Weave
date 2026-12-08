# Drawing Sheet (delivery 1) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans. Native execution in the session.

**Goal:** Make a drawing page from a 3D model: four views, automatic and manual dimensions, vector PDF.
**Architecture:** The 3D worker turns STEP into 2D polylines and snap data per view. Pure functions choose scale,
layout, and dimension values. An SVG layer draws the page inside the existing sheet area, so PDF export is unchanged.
**Spec:** `docs/superpowers/specs/2026-12-08-weave-drawing-sheet-design.md`

## Global Constraints
- Dimension values come from model coordinates only. A missing anchor shows "detached", never an old number.
- Standard scales: 10, 5, 2, 1, 0.5, 0.2, 0.1, 0.05, 0.02, 0.01.
- Line widths 0.5 mm visible, 0.25 mm other; black on white; text follows the document language.
- Wiring pages behave as before. Turkish and English text. No new dependencies.

## Step 0 result (2026-12-08, passed)
`makeProjectedEdges(shape, new ProjectionCamera([0,0,0], dir, x))` returns edges in view coordinates:
`u = P·x`, `v = P·(dir × x)`, v up. Cameras (dir, x): front (0,-1,0),(1,0,0); top (0,0,1),(1,0,0);
left (-1,0,0),(0,-1,0); iso (1,-1,1),(1,1,0). Circle centres come from three `pointAt` samples of exact edges.
Tested on plate, bracket, chamfered box; under 20 ms per view. Cylinder side edges arrive as BSPLINE, so sample all.

## Review Focus
1. Model re-sent with a moved hole: its dimensions detach; they do not jump to another hole.
2. A model far from the origin or very large/small: views stay on the paper, scale stays standard.
3. PDF export with several drawing pages never prints an empty sheet.
4. A `.weave` file with a broken `drawing` field opens without a crash.
5. Switching between wiring and drawing pages leaves no wiring tool active on a drawing.

## Files
| File | Responsibility |
|---|---|
| `src/drawing/views.ts` | camera table, `project` |
| `src/drawing/geometry.ts` | shape to polylines and snap data (worker side) |
| `src/drawing/cleanup.ts` | remove hidden under visible |
| `src/drawing/layout.ts` | scale and view positions |
| `src/drawing/dimensions.ts` | values, automatic set, anchor matching |
| `src/drawing/useDrawing.ts` | load and cache geometry per model |
| `src/drawing/DrawingSheet.tsx` | SVG, drag, dimension tools |

## Interfaces
```ts
type ViewKind = 'front' | 'top' | 'left' | 'iso';
type P2 = [number, number]; type P3 = [number, number, number];
interface Circle { center: P3; radius: number; axis: P3; full: boolean }
interface ViewLines { visible: P2[][]; hidden: P2[][]; bounds: [number, number, number, number] } // minU,minV,maxU,maxV
interface DrawingGeometry { views: Record<ViewKind, ViewLines>; circles: Circle[]; points: P3[]; min: P3; max: P3 }
interface DrawingView { kind: ViewKind; x: number; y: number; hidden: boolean }   // paper mm, view centre
interface Dimension { id: string; view: ViewKind; kind: 'horizontal'|'vertical'|'aligned'|'diameter';
  a: P3; b?: P3; radius?: number; count?: number; offset: number }                // offset: paper mm
interface PageDrawing { modelId: string; scale: number; views: DrawingView[]; dimensions: Dimension[] } // Page.drawing
ProjectMetadata.projection?: 'first' | 'third'
project(kind: ViewKind, p: P3): P2
removeCovered(hidden: P2[][], visible: P2[][], tol = 0.01): P2[][]
drawingGeometry(shape): DrawingGeometry
chooseLayout(g, area: {x,y,w,h}, projection): { scale: number; views: DrawingView[] }
dimensionValue(d: Dimension, g): number | null      // null = detached
autoDimensions(g, scale): Dimension[]
scaleLabel(scale: number): string                    // 2 -> '2:1', 0.5 -> '1:2'
```

### Task 1: Geometry (`views.ts`, `cleanup.ts`, `geometry.ts`; worker accepts `{ bytes, want: 'drawing' }`)
- [ ] Failing tests: `project('front',[1,2,3])` = `[1,3]`, `top` = `[1,2]`, `left` = `[-2,3]`;
  `removeCovered` drops a hidden segment lying on a visible one, keeps the uncovered part of a half-covered one;
  plate fixture: top view has 2 full circles of radius 5, bounds `[-30,-20,30,20]`, front view has hidden lines.
- [ ] Implement, `pnpm test drawing`, typecheck, commit `feat: compute drawing views from a model`.

### Task 2: Layout and dimensions (`layout.ts`, `dimensions.ts`, types)
- [ ] Failing tests: plate on 277×190 area gets a standard scale with all view boxes inside the area and not
  overlapping; first angle puts top below front and left view to its right; third angle mirrors both;
  a part 100000 mm long gets 0.01; `autoDimensions` gives 60, 40, 10 once each and one diameter 10;
  `dimensionValue` is null when an anchor or circle is gone, also when another equal circle exists elsewhere;
  `scaleLabel(0.2)` = `'1:5'`.
- [ ] Implement, test, commit `feat: lay out drawing views and dimensions`.

### Task 3: Drawing page (`useDrawing.ts`, `DrawingSheet.tsx`, `Canvas.tsx`, `App.tsx`, `ModelsDialog.tsx`, locales)
- [ ] Failing browser tests `tests/e2e/24-drawing.spec.ts`: "Çizim oluştur" adds a page with 4 `[data-view]`
  and dimension texts 60, 40, 10, ⌀10; the title block shows the scale; drag a view and undo; delete a
  dimension; add one by two clicks; save/reload keeps it; a wiring page still shows the parts table.
- [ ] Implement. Pages with `drawing` hide wiring tools, parts table, pin map. Export waits until
  every drawing page has geometry. Commit `feat: add drawing pages`.

### Task 4: Safety and export
- [ ] Failing tests: replaced model with moved hole shows "kopuk"; deleted model shows "model bulunamadı";
  broken `drawing` field is dropped on open; PDF export of a detached drawing asks first.
- [ ] `tests/desktop-3d.mjs`: create a drawing and export a vector PDF; assert the PDF text has `60`.
- [ ] Update README and memory.md; full test run; commit; final whole-branch review.
