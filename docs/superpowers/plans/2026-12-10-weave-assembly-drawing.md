# Assembly Drawing Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans. Steps use checkbox syntax.

**Goal:** One drawing sheet per assembly: assembled view, exploded view with draggable parts, balloons, parts list.

**Architecture:** An assembly sheet is a `PageDrawing` of the whole model with one iso view plus `exploded`.
Pure math is in `src/drawing/exploded.ts`. The worker removes hidden lines from the moved parts together.
`src/drawing/ExplodedView.tsx` draws and drags inside the existing sheet SVG.

**Spec:** docs/superpowers/specs/2026-12-10-weave-assembly-drawing-design.md

## Global Constraints
- No new dependency. No hardcoded user-facing text (src/i18n.test.ts). Sheet texts use the document language.
- A drag moves a part in the view plane. Moves are undoable.
- Project files are untrusted: `isPageDrawing` checks the new field.

## Review Focus
- Paper size change: relayout keeps one iso view and the exploded view (not four views).
- A part name such as `constructor`: stored balloon lookup must use `Object.hasOwn`.
- A part deleted from the models: the sheet drops it; no crash with zero parts.
- A part sent again: its stored offset still applies (model id stays).
- A part that cannot be projected: warning on the sheet, export asks.

### Task 1: Math, types, validation
Files: create `src/drawing/exploded.ts`, `exploded.test.ts`; modify `src/types/index.ts`, `isPageDrawing.ts`, `createDrawing.ts`.
Produces: `assemblyParts(models, name)`, `autoOffset(part, whole): P3`, `moveOffset(offset, dx, dy, scale): P3`,
`layoutAssembly(whole, parts, area)`, `createAssemblyDrawing(modelId, name, whole, parts, paper, projection)`.
- [ ] failing tests, then code, then commit

### Task 2: Hidden lines of the moved set
Files: modify `geometry.ts` (`explodedLines(shapes)`), `worker.ts`, `loadMesh.ts`, `useGeometry.ts` (`getExploded`, `useExploded`).
- [ ] failing test in `geometry.test.ts` (a part behind another loses its covered edges), code, commit

### Task 3: Sheet
Files: create `ExplodedView.tsx`; modify `DrawingSheet.tsx`, `App.tsx` (create page, export check), `ModelsDialog.tsx`, locales.
- [ ] implement, typecheck, unit tests, commit

### Task 4: Real app
Files: `tests/desktop-3d.mjs`, `README.md`, `memory.md`.
- [ ] create the sheet from the three-file assembly, drag a part, check PDF text; screenshot; commit
