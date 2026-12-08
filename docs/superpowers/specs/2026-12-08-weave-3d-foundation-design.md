# Weave 3D foundation: design (part 1 of 4)

Date: 2026-12-08. Status: approved. Changed the same day: direct send from SolidCraft (user request). Size: project.

## Intent
Weave gets 3D support. The user imports models made in SolidCraft (as STEP files).
Later parts turn them into technical drawings that are easier to use than Fusion's Drawing workspace,
and into products in wiring schematics.

## Roadmap (agreed with the user)
1. **3D foundation (this document):** import STEP, store it, view it.
2. Manufacturing drawing: views, dimensions, sections, tolerances, title block, PDF/DXF. Several deliveries.
3. 3D model in the schematic: pick a view angle, it becomes a product image, place ports on it.
4. Assembly drawing: exploded view, balloons, parts list.

## Goals
- **Main flow:** a "Send to Weave" button inside SolidCraft puts the open design into Weave. No file handling by the user.
- Sending the same design again updates that model. If Weave is closed, the model waits and arrives at the next start.
- Fallback: add a `.step` / `.stp` file by hand (models from other CAD programs).
- Rotate, pan, zoom, fit. Standard views: front, back, left, right, top, bottom, isometric.
- Show solids with their edges. Show the overall size in mm.
- The model is saved with the project and in the `.weave` file. Rename and delete models.
- Keep exact geometry (not only a triangle mesh), so part 2 can compute hidden lines and sections.

## Non-goals
- Editing or creating 3D geometry. SolidCraft does that.
- Reading `.sc` files. Changing SolidCraft's source. A network or control-channel link to SolidCraft.
- IGES, STL, OBJ, 3MF.
- 3D cable routing.
- Android and iOS (desktop first; the 3D button is hidden there).
- Anything from parts 2-4, including a part tree, measuring, and colors from the STEP file.

## Anti-goals (failure even if it works)
- The app starts slower or the schematic canvas gets slower for users who never open a model.
- A broken or huge file freezes or crashes the app, or damages the project.
- Model data leaves the machine.

## Approaches
| Approach | Trade-off |
|---|---|
| Use SolidCraft as the drawing engine | Drawing logic exists, but Weave depends on a fast-moving program. Rejected by the user. |
| `occt-import-js` (STEP to mesh, ~12 MB) | Small, but no exact geometry: part 2 cannot compute hidden lines or sections from it. |
| **OpenCascade through `replicad` + `replicad-opencascadejs`** | Exact geometry and hidden line removal. Larger (~49 MB unpacked package). **Builder default.** |

The user picked "Weave has its own engine". The library choice is the builder's call.

## Send from SolidCraft
| Approach | Trade-off |
|---|---|
| **A. SolidCraft plugin writes into a folder that Weave watches. Picked by the user.** | Button is in SolidCraft; no SolidCraft changes. One install and one folder approval. |
| B. "Get from SolidCraft" button in Weave over the control channel | No plugin, but the button is not in SolidCraft. |
| C. Change SolidCraft | Depends on their acceptance or on our own fork. |

- **Plugin** (`solidcraft-plugin/` in this repository): one ribbon and File menu entry. It runs `file.export` (STEP)
  into one approved folder. It asks for no other access.
- **Inbox folder:** `~/Weave-Inbox` (builder default). Weave's main process creates it, reads it, and watches it.
- **Intake:** apply the same checks as a hand import. Add the model to the open project and show a notice.
  With no open project, keep the file until one is open. Delete the inbox file only after the project is saved.
  Move a bad file to `~/Weave-Inbox/rejected/` and show why.
- Read only regular `.step` files directly in the inbox. Ignore links and subfolders.
- Same design name updates the same model. The trial decides if SolidCraft offers a better identity.

## Design
- **Worker:** all OpenCascade work runs in a Web Worker. The WASM loads on first use only.
- **Viewer:** `three.js`, loaded lazily. Light and dark theme.
- **UI:** a "3D models" button in the toolbar opens a large window: model list on the left, viewer on the right.
  Text in Turkish and English.
- **Storage:** `ProjectData.models?: { id, name, step }[]`, where `step` is the gzip-compressed file as base64.
  The mesh is computed when a model is opened and cached in memory only.
- **Code:** `src/model3d/` (worker, store helpers, viewer component).

## Safety
- File limit: 50 MB. Reject a file that fails to parse, and leave the project unchanged.
- Loading shows progress and a Cancel button. Cancel ends the worker.
- The same limit and checks apply to models inside an opened `.weave` file.
- The WASM ships inside the app. No network request.
- Deleting a model asks for confirmation.

## Step 0: prove it before building
A throwaway trial in the packaged Linux app:
1. OpenCascade WASM loads in a worker over `app://`.
2. A SolidCraft STEP export opens.
3. Hidden line projection of that model returns visible and hidden edges.
5. A minimal SolidCraft 0.58.0 plugin adds a button and exports STEP into an approved folder.
4. Record: installer size increase, load time, parse time, memory.

Report the numbers to the user. Stop if item 1, 2, 3, or 5 fails.

## Constraints and risks
- LGPL-2.1: ship the WASM as a separate file and add the license notice.
- Weave 0.2.0 may drop `models` when it saves a newer project (not tested). Say so in the release notes.
- Large models make autosave and `.weave` files heavier. Real projects are already ~19 MB.
- No sample STEP file exists yet. Ask the user for a real one; otherwise export one from SolidCraft.

## Done means
In the installed desktop app: import a SolidCraft STEP file, rotate it, switch standard views,
close and reopen the project, and the model is still there. A bad file shows a clear error.
In SolidCraft: press "Send to Weave" and the design appears in Weave; change it, send again, it updates.

## Tests
- Unit: compress/decompress round trip, size and format rejection, project save/load with models.
- Browser: import a small STEP fixture, see the viewer, delete the model, bad file error.
- Existing tests still pass.

## Left to the builder
Window layout details, mesh quality settings, message format between worker and app.
