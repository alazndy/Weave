# Project Memory: Weave

## Context
- **Status:** v1.0.0 released (2026-12-15). main, integration and tag v1.0.0 are on GitHub.
- **Stack:** React 19, TypeScript, Vite, Electron, Vitest, Playwright.
- **Last milestone:** Turkish/English coverage with a separate document language.

## Active Objectives
- [ ] 3D support and technical drawings from STEP. Part 1 built on `feat/3d-models` (spec and plan in
  `docs/superpowers/`). Next: user installs the SolidCraft plugin and tries it; then part 2 (manufacturing drawing).
- [ ] Browser tests in `06-connections`, `11-connection-editing`, `21-junctions` fail on this machine,
  also on commit 312d2b2 (2026-12-08). Find the cause.
- [ ] MCP connection for AI agents. Design (waiting for user approval):
  `docs/superpowers/specs/2026-11-27-weave-mcp-design.md`.
- [ ] Collect user feedback on the installed build.
- [ ] Review `pnpm audit --prod` results (70 findings on 2026-11-26, not caused by this work).

## Technical Decisions
- Memoized canvas children get stable handlers (`useStableHandlers`); stale closures caused jumps and bad undo.
- App language drives the interface. `ProjectMetadata.docLanguage` drives sheet text and exports (user decision).
  Rules: `docs/superpowers/plans/2026-11-26-i18n.md`.
- User rule: every title-block heading follows the document language. A typed heading is stored per language
  (`legendHeadings`, `CustomField.labels`). The old `legendLabels` stays in the file but is not shown.
- A junction is passed to cable code as a zero-size virtual part (`src/utils/junctions.ts`).
- Port compatibility is not checked through junctions (accepted by the user).

## Important Links & Paths
- Local install: `scripts/install-linux.sh` uses an existing `release/linux-unpacked`; run `pnpm run desktop:build` first.
- Browser tests: `PLAYWRIGHT_CHROMIUM_PATH=/usr/bin/chromium pnpm exec playwright test` (about 8-13 min).

## Current Focus
`src-tauri/` is untracked build output from the Tauri experiment.

## Change Log & Agent Trail
- [2026-11-26] [Claude Kaira]: Fixed drag jumps, undo, wheel zoom, panning. Added port detail cards and wire junctions
  (196 browser tests, 64 unit tests passed). Bundled translations. At that time the installed build had no junctions.
- [2026-11-26] [Claude Kaira]: Translated the interface and sheet text. Added the document language setting.
  Fixed `html lang`: English uppercase text showed dotted İ. Unit tests: 71 passed. Browser tests: 195 of 200 passed
  in the full run; the other 5 passed when run alone (machine load about 15).
- [2026-11-26] [Claude Kaira]: Installed the build of commit 876774f on this machine. The app took more than 30 s to quit.
  Data backup: `~/.local/share/weave-backups/config-20261126-180655`.
- [2026-11-26] [Claude Kaira]: Fixed title-block headings that did not follow the document language. Not installed yet.
- [2026-11-26] [Claude Kaira]: Set version 0.2.0 for the GitHub release (user request).
- [2026-11-27] [Claude Kaira]: Published release v0.2.0 (Windows only) from commit 6762e6f. Browser tests: 168 passed and
  33 failed in the full run under load; all 33 passed when run with one worker. The local Linux install is older (876774f).
  Releases: push a `v*` tag; `.github/workflows/desktop-windows.yml` builds and publishes. No Linux update feed exists.
- [2026-11-27] [Claude Kaira]: Installed 0.2.0 (commit 38f8666) on this machine. Data backup: `~/.local/share/weave-backups/config-20261127-014553`.
- [2026-11-27] [Claude Kaira]: Wrote the MCP connection design (user picked: local bridge over a Unix socket). No product code yet.
- [2026-12-08] [Claude Kaira]: Wrote the 3D foundation design. User decisions: own engine (not SolidCraft's),
  manufacturing drawings before assembly drawings, 3D models usable in schematics. No product code yet.
- [2026-12-08] [Claude Kaira]: Built 3D part 1: STEP models in the project, 3D window, `~/Weave-Inbox` intake, SolidCraft
  plugin `solidcraft-plugin/`. SolidCraft 0.58.0 is in `~/Applications/solidcraft-0.58.0/`. Plugin tested with the CLI only.
- [2026-12-08] [Claude Kaira]: Final review fixes: decompression now stops at the limit; an inbox file is removed only
  after its own project is saved. Open minors: empty STEP shows the "invalid file" text; Cancel needs reselect to retry;
  a new file is meshed twice; rejected files with the same name overwrite each other.
- [2026-12-08] [Claude Kaira]: Built drawing pages (part 2, delivery 1) in `src/drawing/`. Next deliveries: section and
  detail views, tolerances, DXF, flat pattern. Open minors: holes made of two half circles get no diameter (not verified); very large parts (over about 27 m on A4)
  fall off the paper; a thickness change can detach a still-valid point dimension; geometry cache is never cleared.
- [2026-12-09] [Claude Kaira]: Added section and detail views (drawing delivery 2). Next: tolerances, DXF, flat pattern.
- [2026-12-09] [Claude Kaira]: One Dimension tool and icon toolbar. Next: drop .step/.sc/.f3d files (convert with
  solidcraft-cli), then parts/assembly from SolidCraft with exploded view and parts list (user chose this over building assemblies in Weave).
- [2026-12-09] [Claude Kaira]: Drop .step/.sc/.f3d on the window (electron/cad.ts runs solidcraft-cli). .f3d untested (no sample).
  Next: parts and assembly from SolidCraft (parts list, exploded view).
- [2026-12-09] [Claude Kaira]: Ports on 3D models (ModelPort in ProjectModel.ports) -> template from a view (src/model3d/ports.ts, snapshot.ts).
  Roadmap step 3 done except: no 3D port drag, hidden-side ports dropped per view. Next: parts and assembly (parts list, exploded view).
- [2026-12-09] [Claude Kaira]: Drawing: dimension text/tolerance/thread, DXF (src/drawing/dxf.ts, svg walker), notes with leaders,
  material+mass, title block part name, half section. Still missing: stepped section, fit symbols, surface finish, GD&T, ordinate dims.
- [2026-12-09] [Claude Kaira]: Assemblies from SolidCraft: plugin 0.2.0 sends <design>~<id>~<part>.step then <design>~assembly.step;
  Weave groups them (src/model3d/assemblies.ts, ProjectModel.assembly). Next: assembly drawing (assembled + exploded view, balloons, parts table).
- [2026-12-10] [Claude Kaira]: Assembly drawing done (src/drawing/exploded.ts, ExplodedView.tsx, PageDrawing.exploded).
  Parts move in the view plane; worker removes hidden lines from the moved set. No dimensions or explode lines on this sheet.
- [2026-12-10] [Claude Kaira]: Fixed: a re-sent assembly now drops parts that are gone (assemblies.ts dropGone); parts with ports or a drawing stay as loose models.
- [2026-12-10] [Claude Kaira]: Backlog (user: not much needed now, keep as note).
  Drawing: A2/A1/A0 paper; ISO fits (H7/g6); surface roughness; GD&T and datums; stepped section; chamfer,
  chain and baseline dimensions; sheet-metal flat pattern; custom material density; large parts can leave the paper.
  Assembly: shared part library across projects; make all part drawings at once; explode lines; move the whole
  exploded view; dimensions on the assembly sheet; part material and number from SolidCraft.
  Platform: no 3D models on Android/iOS; .sc/.f3d tool is found automatically only in ~/Applications (set SOLIDCRAFT_CLI elsewhere).
  Unchecked: .f3d with a real file; wiring arrow markers in PDF; large real assembly.
- [2026-12-10] [Claude Kaira]: UI redesign step 1 done: app bar + tool ribbon (components/layout/Ribbon.tsx, Toolbar.tsx).
- [2026-12-10] [Claude Kaira]: UI redesign step 2 done: library/project panel opened from the app bar, browser card, properties card (layout/FloatingCards.tsx). Canvas uses overflow-clip: it scrolled itself and caused the "flaky" e2e tests (232/232 now). Fit-to-screen fixed (arguments were swapped). Next: step 3 (3D Part workspace).
- [2026-12-11] [Claude Kaira]: Audit done. Fixed: autosave no longer deletes projects past 20; broken project files are rejected (utils/projectFile.ts) and a crash shows ErrorScreen; pdf.js runs with isEvalSupported:false (CVE-2024-4367, no exploit test). Open: devices vanish on library switch, opening a file overwrites library templates, .weave carries the whole library (one root cause: the project has no template copy of its own); no "new project"/recent list after the welcome screen; Electron 33 and other advisories; Google Fonts at runtime; CI skips e2e; light theme canvas; ribbon wraps at 960px; duplicate panel tabs / two X buttons.
- [2026-12-11] [Claude Kaira]: Project parts split from the library (spec 2026-12-11-weave-project-parts-design.md, utils/projectParts.ts). Fixes the three open library bugs. Deleting a library part now keeps placed devices and is not undoable. Note: the ribbon "image export" button has the accessible name "Kaydet".
- [2026-12-13] [Claude Kaira]: Polish done: "New / recent projects" button (saves first), no duplicate panel tabs, one close button on the properties card, 3D in its own ribbon group, image export icon and name, fonts bundled (Inter, JetBrains Mono; no Google request), legacy window.print CSS and i18next-http-backend removed. Audit item "light theme canvas is grey" was wrong (screenshot taken behind a dialog). Still open: CI e2e, Electron 33 and advisories, App.tsx split, ribbon wraps at 960px. Next after that: UI redesign step 3.
- [2026-12-13] [Claude Kaira]: UI redesign step 3 done: the 3D Part workspace (model3d/PartsWorkspace.tsx) replaces the models dialog; its tools are in the ribbon; sheet shortcuts and undo are off there. Returning from it resets the sheet zoom (as grid view does). Next: step 4, then release.
- [2026-12-13] [Claude Kaira]: UI redesign step 4 done: title block and parts list can be dragged (titleBlockPos, bomPos), "Antet" and "Yerleşim" panels; paper size and orientation moved from the Project tab to the layout panel. Next: release.
- [2026-12-13] [Claude Kaira]: Released 0.3.0 (GitHub release v0.3.0): Windows exe+zip, macOS dmg arm64+x64 (ad-hoc signed, no updater), Linux AppImage+deb+pacman. CI builds all three on v* tags. macOS and Windows installers are not tried by a person.
- [2026-12-13] [Claude Kaira]: Branch feat/agent-access: MCP server in the desktop app (electron/agentServer.ts, src/agent/tools.ts), off by default; checked with Claude Code and OpenCode (tests/desktop-agent.mjs). Released in 0.4.0 together with deb/pacman self-update. macOS self-update: own certificate (backup in ~/.config/weave-signing, secrets MAC_CSC_*); tests/mac-update.mjs proves an update on CI (arm64). Released in 0.4.1. First tag run failed on a GitHub upload outage (HTTP 502); `gh run rerun --failed` fixed it.
  Canvas and drawing tools portal into the ribbon (InRibbon). Next: step 2 (library panel, browser tree, properties card).
  Spec: docs/superpowers/specs/2026-12-10-weave-ui-redesign-design.md. Title block and parts table keep their design.
- [2026-12-14] claude_kaira: Drawing pack 1 on branch feat/drawing-pack-1 (not released): ISO 286 fits, surface finish symbol, chamfer dimension, thread drawing, DXF hatching. Next: GD&T/datum/ordinate/stepped section, then page templates, then sheet metal.
- [2026-12-14] claude_kaira: Drawing pack 2 on feat/drawing-pack-1 (not released): chain/baseline/ordinate dimensions, datum + GD&T frames, stepped section, compact sheet ribbon. All tests pass (3D e2e only with swiftshader on system Chromium 159). Next: page templates, then sheet metal.
- [2026-12-14] claude_kaira: feat/templates-sheetmetal-pdf (not released): page templates, sheet metal flat pattern + 1:1 DXF, PDF product import as deletable vector objects (SVG). public/standard_fonts holds pdf.js fonts.
- [2026-12-15] claude_kaira: PDF editor makes ports from drawn objects (P); arrow keys set port direction. Port label field no longer takes focus on open.
- [2026-12-15] claude_kaira: port view. ProductTemplate.portView + variant part `<id>#port` (utils/portView.ts) so sheet lookups by templateId need no change. Tailwind v4 `dark:` follows the OS, not the .dark class: use `.dark .drawing-dark` in index.css.
- [2026-12-15] claude_kaira: general diagrams = shapes as built-in parts `shape:<kind>` (utils/shapes.ts, instance text/fill/stroke). Next, agreed with user: data binding (Excel/CSV only), then live collaboration on the same office network (no outside server).
- [2026-12-15] claude_kaira: data tables (Excel/CSV) in ProjectMetadata.dataTables; ProductInstance.data {table,key}; utils/dataTable.ts reads xlsx itself (zip + DecompressionStream, no dependency). Next: live collaboration on the office LAN.
- [2026-12-15] claude_kaira: live collaboration. Host runs a Node http server in the Electron main process (electron/collab.ts, SSE down + POST up, 6-digit code, local addresses only); renderer merges per-field with Lamport stamps (src/collab/sync.ts, random-order convergence test). Undo is off in a session. Check with tests/desktop-collab.mjs (two packaged apps, WEAVE_BIN). Not built: remote cursors, encryption.
- [2026-12-15] claude_kaira: library info. ProductTemplate.category/manufacturer/tags; utils/libraryInfo.ts (search, tag filter, group); quick edit dialog from the card menu; fields are at the END of EditorSidebar on purpose (e2e tests click fixed pixel coords; a taller block above the tools scrolls the canvas).
- [2026-12-15] claude_kaira: checked export in the real app (tests/desktop-export.mjs: dark-mode diagram -> PDF via pdftoppm + PNG): light, shapes whole; shape ports now `no-print`. BOM/CSV carry manufacturer and category (columns only when some part has them). Port view beside its device: ProductInstance.viewOf. Still not run: pnpm audit.
- [2026-12-15] claude_kaira: bulk shapes from a data table (utils/bulkShapes.ts, TableShapesModal, ribbon button shown only when the project has a table). Next candidates: diagram templates, collab cursors.
- [2026-12-15] claude_kaira: several views per part. ProductTemplate.views: PartView[] (id `port` for the legacy first view, else `v`+8 hex); legacy `portView` is only read (viewsOf). Variant part id = `<id>#<viewId>`; pdfVector View.views: number[][] (Part is a number, 0 = main). Context menu/picker list views; testids context-add-view-<id>, context-switch-view-<id>.
- [2026-12-15] claude_kaira: Released 1.0.0 (user approved). Pushed feat/templates-sheetmetal-pdf, integration and main (fast-forward), annotated tag v1.0.0; CI and all three desktop builds green; release created with --latest=false, feeds latest*.yml checked (1.0.0, all files present), then set as latest. Linux/macOS workflows run only on tags or by hand (dispatched them on main first). 3D e2e tests need WebGL (not on system Chromium). Installers not tried by a person.
