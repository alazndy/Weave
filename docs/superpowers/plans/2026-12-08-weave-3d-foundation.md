# Weave 3D Foundation Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Send a design from SolidCraft into Weave with one button (or add a STEP file by hand), store it, and view it in 3D.

**Architecture:** OpenCascade (through `replicad`) runs in a Web Worker and turns STEP into a mesh. `three.js` draws the mesh in a dialog. The project stores the compressed STEP text, never the mesh.

**Tech Stack:** React 19, Vite 6, Electron 33, Vitest, Playwright, `replicad@1.2.1`, `replicad-opencascadejs@1.2.1` (single-thread build, 22 MB WASM), `three`.

**Spec:** `docs/superpowers/specs/2026-12-08-weave-3d-foundation-design.md`

## Global Constraints
- File types: `.step`, `.stp`. Limit: 50 MB (`50 * 1024 * 1024` bytes), also after decompression.
- WASM and `three.js` load only when the 3D window needs them. The main bundle must not import them.
- No network request. The WASM ships inside the app.
- Desktop and browser only. Hide the button when `Capacitor.isNativePlatform()`.
- All interface text in `src/locales/en.json` and `tr.json` (follow the existing key style).
- License notice for LGPL-2.1 (OpenCascade build) ships with the app.
- Use `pnpm`. Run `pnpm audit --prod` after adding dependencies; report new findings only.

## Review Focus
1. A text file renamed to `.step`: clear error, project unchanged (Task 3).
2. A small `.weave` file whose model expands past 50 MB: rejected, no memory blow-up (Task 2).
3. Closing the window or switching project during a load: the old result never appears (Task 4).
4. A STEP with surfaces only or an empty file: "no geometry" error, not an empty viewer (Task 3).
5. Opening a project without `models` after one with models: the list is empty (Task 4).

## Files
| File | Responsibility |
|---|---|
| `src/model3d/stepData.ts` | validate, compress, decompress (pure) |
| `src/model3d/occ.ts` | STEP blob to mesh with replicad (no DOM) |
| `src/model3d/worker.ts` | worker entry around `occ.ts` |
| `src/model3d/loadMesh.ts` | start and cancel the worker |
| `src/model3d/Viewer.tsx` | three.js view |
| `src/model3d/ModelsDialog.tsx` | list, import, rename, delete, viewer |

---

### Task 1: Prove the engine (spec "Step 0") and make the test fixture

**Files:**
- Modify: `package.json`
- Create: `scripts/make-step-fixture.mjs`, `tests/fixtures/plate.step`
- Create (throwaway, scratchpad only): the trial worker and notes

**Interfaces:**
- Produces: `tests/fixtures/plate.step`, a 60 x 40 x 10 mm plate with one 10 mm through hole.

- [ ] **Step 1:** `pnpm add replicad@1.2.1 replicad-opencascadejs@1.2.1 three && pnpm add -D @types/three`
- [ ] **Step 2:** Write the script: `setOC(await opencascade())`, build the plate with `replicad`, write `shape.blobSTEP()` to the fixture.
- [ ] **Step 3:** Run `node scripts/make-step-fixture.mjs`. Expected: the file starts with `ISO-10303-21;`.
- [ ] **Step 4:** Trial in the packaged app (`pnpm run desktop:build`): a temporary worker loads the WASM over `app://`, runs `importSTEP` on the fixture, then `drawProjection(shape, 'front')`. Expected: non-empty `visible` and `hidden`.
- [ ] **Step 5:** Repeat step 4 with a SolidCraft export (the user's file; if none, export one with `solidcraft-cli run <script> --out part.step`; ask before installing SolidCraft).
- [ ] **Step 6:** Record installer size before/after, load time, parse time, memory. Report them to the user. **Stop if load, import, or projection fails.**
- [ ] **Step 7:** Remove the trial code. Commit `package.json`, lockfile, script, fixture: `chore: add 3D engine dependencies and STEP fixture`

If the WASM fails to load over `app://`, the first suspect is the content type from `protocol.handle` in `electron/main.ts`.

Trial results so far (2026-12-08, Node, not yet the packaged app): SolidCraft 0.58.0 export of `examples/bracket.json`
loads (119 ms), imports (69 ms), and projects front/top/right with visible and hidden lines. RSS 427 MB.
For part 2: hidden lines repeat visible lines and some curves arrive as polylines; both need cleanup.

- [ ] **Step 8:** Plugin trial (needs the `rust-wasm` package; ask the user). Build a minimal plugin against
  SolidCraft 0.58.0's `crates/craft-plugin/wit/plugin.wit`, run `solidcraft-cli plugin check` and `plugin test`.
  Record whether `file.export` writes into a granted folder and which design name or id the plugin can read. **Stop if it cannot export.**

### Task 2: STEP data rules and project type

**Files:**
- Create: `src/model3d/stepData.ts`, `src/model3d/stepData.test.ts`
- Modify: `src/types/index.ts` (`ProjectData`)

**Interfaces:**
- Produces:
  - `interface ProjectModel { id: string; name: string; step: string }` in `src/types`; `ProjectData.models?: ProjectModel[]`
  - `MAX_STEP_BYTES = 50 * 1024 * 1024`
  - `class StepError extends Error { code: 'type' | 'size' | 'format' | 'empty' }`
  - `checkStepFile(name: string, bytes: Uint8Array): void`
  - `packStep(bytes: Uint8Array): Promise<string>` (gzip, base64)
  - `unpackStep(step: string, limit = MAX_STEP_BYTES): Promise<Uint8Array>`

- [ ] **Step 1:** Write failing tests (first line `// @vitest-environment node`):

```ts
const ok = new TextEncoder().encode('ISO-10303-21;\nHEADER;');
it('round trips', async () => expect(await unpackStep(await packStep(ok))).toEqual(ok));
it('rejects a wrong extension', () => expect(() => checkStepFile('a.stl', ok)).toThrow(expect.objectContaining({ code: 'type' })));
it('rejects non-STEP content', () => expect(() => checkStepFile('a.STP', new TextEncoder().encode('hello'))).toThrow(expect.objectContaining({ code: 'format' })));
it('rejects a big file', () => expect(() => checkStepFile('a.step', new Uint8Array(MAX_STEP_BYTES + 1))).toThrow(expect.objectContaining({ code: 'size' })));
it('stops decompression at the limit', async () => await expect(unpackStep(await packStep(new Uint8Array(2000)), 1000)).rejects.toMatchObject({ code: 'size' }));
it('rejects broken base64', async () => await expect(unpackStep('%%%')).rejects.toMatchObject({ code: 'format' }));
```

- [ ] **Step 2:** `pnpm test src/model3d` — expected FAIL (module missing).
- [ ] **Step 3:** Implement with `CompressionStream` / `DecompressionStream`. Count bytes while reading and cancel at the limit.
- [ ] **Step 4:** `pnpm test src/model3d && pnpm typecheck` — expected PASS.
- [ ] **Step 5:** Commit `feat: add STEP model data rules`

### Task 3: Mesh in a worker

**Files:**
- Create: `src/model3d/occ.ts`, `src/model3d/occ.test.ts`, `src/model3d/worker.ts`, `src/model3d/loadMesh.ts`

**Interfaces:**
- Consumes: `StepError` (Task 2).
- Produces:
  - `interface ModelMesh { positions: Float32Array; normals: Float32Array; indices: Uint32Array; edges: Float32Array; size: [number, number, number] }` (`edges` = line segment pairs, `size` in mm)
  - `meshStep(step: Blob): Promise<ModelMesh>` in `occ.ts` (the caller calls `setOC` first)
  - `loadMesh(bytes: Uint8Array): { result: Promise<ModelMesh>; cancel(): void }`

- [ ] **Step 1:** Write failing tests (`// @vitest-environment node`, load OpenCascade as the fixture script does):

```ts
it('meshes the fixture', async () => {
  const m = await meshStep(new Blob([readFileSync('tests/fixtures/plate.step')]));
  expect(m.size.map(Math.round)).toEqual([60, 40, 10]);
  expect(m.indices.length).toBeGreaterThan(0);
  expect(m.edges.length % 6).toBe(0);
});
it('rejects a broken file', async () => await expect(meshStep(new Blob(['ISO-10303-21;\ngarbage']))).rejects.toMatchObject({ code: expect.stringMatching(/format|empty/) }));
it('rejects a file with no geometry', async () => await expect(meshStep(new Blob(['ISO-10303-21;\nHEADER;\nENDSEC;\nDATA;\nENDSEC;\nEND-ISO-10303-21;']))).rejects.toMatchObject({ code: expect.stringMatching(/format|empty/) }));
```

- [ ] **Step 2:** `pnpm test src/model3d/occ` — expected FAIL.
- [ ] **Step 3:** Implement with `importSTEP`, `shape.mesh()`, `shape.meshEdges()`, `shape.boundingBox`. Delete OpenCascade objects after use.
- [ ] **Step 4:** Implement `worker.ts` (init once, import the WASM with `?url`, post transferable arrays, post `{ error: code }` on failure) and `loadMesh` (one worker per load; `cancel` calls `terminate` and rejects).
- [ ] **Step 5:** `pnpm test src/model3d && pnpm typecheck && pnpm build` — expected PASS; the build lists a separate `.wasm` asset.
- [ ] **Step 6:** Commit `feat: mesh STEP files in a worker`

### Task 4: Models window and project saving

**Files:**
- Create: `src/model3d/Viewer.tsx`, `src/model3d/ModelsDialog.tsx`, `tests/e2e/11-models-3d.spec.ts`
- Modify: `src/App.tsx` (state; autosave effect near line 297; `handleSaveProject`; `applyProjectData`), `src/components/layout/Toolbar.tsx` (optional prop `openModels?: () => void`), `src/locales/en.json`, `src/locales/tr.json`

**Interfaces:**
- Consumes: `ProjectModel`, `checkStepFile`, `packStep`, `unpackStep`, `loadMesh`, `ModelMesh`.
- Produces: `<ModelsDialog open onOpenChange models onChange={(next: ProjectModel[]) => void} theme />`; `<Viewer mesh view theme />` with `view: 'front'|'back'|'left'|'right'|'top'|'bottom'|'iso'`.

Rules:
- `applyProjectData` sets `models` to `data.models` (only entries with string `id`, `name`, `step`), else `[]`. It never merges.
- Delete asks `confirm()`, as other deletes do in `App.tsx`. Models are not in undo history.
- Z is up (CAD convention). Front looks along +Y. Orthographic camera; rotate, pan, zoom with `OrbitControls`; a Fit button.
- Lazy-load `ModelsDialog` with `React.lazy`.
- A load shows a spinner and Cancel. Unmount, model change, or project change calls `cancel()`.
- Size text: `60 × 40 × 10 mm`.
- One error message per `StepError` code.

- [ ] **Step 1:** Write failing browser tests (English labels set as in the other specs):

```ts
test('imports a STEP file and keeps it after reload', ...)   // set plate.step; expect '60 × 40 × 10 mm' and a canvas; reload; open recent project; model name 'plate' listed
test('rejects a bad file', ...)                              // 'bad.step' with text 'hello'; error text visible; list empty
test('renames and deletes a model', ...)                     // accept the confirm; list empty
test('a new project has no models', ...)                     // import, new project, open window: list empty
```

- [ ] **Step 2:** `PLAYWRIGHT_CHROMIUM_PATH=/usr/bin/chromium pnpm exec playwright test 11-models-3d` — expected FAIL.
- [ ] **Step 3:** Implement viewer, dialog, toolbar button, App wiring, translations.
- [ ] **Step 4:** Same command — expected PASS. Then `pnpm test && pnpm typecheck`.
- [ ] **Step 5:** Commit `feat: add 3D models window`

### Task 5: Inbox intake

**Files:**
- Create: `electron/inbox.ts`, `electron/inbox.test.ts` (add `electron/**/*.test.ts` to `vitest.config.ts`), `src/model3d/useInbox.ts`
- Modify: `electron/main.ts`, `electron/preload.ts`, `src/App.tsx`

**Interfaces:**
- Consumes: `checkStepFile`, `packStep`, `ProjectModel`.
- Produces:
  - `listInbox(dir: string): Promise<{ file: string; name: string }[]>`, `readInbox(dir, file): Promise<Uint8Array>`,
    `finishInbox(dir, file, ok: boolean): Promise<void>` (delete, or move to `rejected/`)
  - preload: `inbox.list()`, `inbox.read(file)`, `inbox.finish(file, ok)`, `inbox.onChange(cb): () => void`
  - `upsertModel(models: ProjectModel[], name: string, step: string): ProjectModel[]` (same name keeps the id)

Rules: folder `~/Weave-Inbox`. Only regular `.step`/`.stp` files directly inside (use `lstat`); `file` must equal its own basename.
Reject files over 50 MB before reading. Wait until size and mtime are stable for 1 s. Take files only when a project is open.
Call `finish(file, true)` only after `saveProject` resolves for a state that contains the model. Show a notice per model.

- [ ] **Step 1:** Failing tests: links and subfolders are not listed; `readInbox(dir, '../x.step')` rejects; an oversize file rejects;
  `finishInbox(dir, f, false)` moves it to `rejected/`; `upsertModel` twice with one name gives one entry with the same id.
- [ ] **Step 2:** `pnpm test inbox` — FAIL.  **Step 3:** Implement.  **Step 4:** `pnpm test && pnpm typecheck && pnpm electron:typecheck` — PASS.
- [ ] **Step 5:** Commit `feat: receive models from an inbox folder`

### Task 6: SolidCraft plugin "Send to Weave"

**Files:**
- Create: `solidcraft-plugin/` (Rust crate, manifest, `tests/send.json`, README with install steps)

**Interfaces:**
- Produces: `<design name>.step` in the granted folder `~/Weave-Inbox`.

Rules: plugin id `weave-send`; one entry; slots: ribbon `Model` and menu `File`; commands: `file.export` plus what Step 8 showed
is needed for the name; permissions: command group `file` and the one folder, read and write. Sanitize the file name.

- [ ] **Step 1:** Write `tests/send.json`; `solidcraft-cli plugin test solidcraft-plugin --require-cases` — FAIL.
- [ ] **Step 2:** Implement from the Step 8 trial. **Step 3:** same command and `plugin check` — PASS.
- [ ] **Step 4:** In the real app (`~/Applications/solidcraft-0.58.0/`): install, approve the folder, send, see it in Weave, change, send again.
- [ ] **Step 5:** Commit `feat: add SolidCraft send-to-Weave plugin`

### Task 7: Ship checks

**Files:**
- Create: `public/THIRD-PARTY-LICENSES.txt`, `tests/desktop-3d.mjs` (follow `tests/desktop-smoke.mjs`)
- Modify: `README.md`, `memory.md`

- [ ] **Step 1:** Add the license text for OpenCascade (LGPL-2.1 with the OCCT exception), replicad (MIT), three (MIT), copied from the installed packages and upstream.
- [ ] **Step 2:** `desktop-3d.mjs`: new project, import the fixture, expect the size text, restart, model still listed.
- [ ] **Step 3:** `pnpm run desktop:build && WEAVE_BIN=release/linux-unpacked/weave node tests/desktop-3d.mjs` — expected PASS.
- [ ] **Step 4:** Full browser run and `pnpm audit --prod`. Report real results.
- [ ] **Step 5:** README: the feature, and "Weave 0.2.0 may drop 3D models if it saves a newer project". Update `memory.md`.
- [ ] **Step 6:** Commit `docs: record 3D model support`

Installing on this machine is a separate step; ask the user first.
