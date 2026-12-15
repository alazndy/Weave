# Weave

![Status](https://img.shields.io/badge/Status-Alpha-rose) ![License](https://img.shields.io/badge/License-MIT-green)

Weave is a standalone editor for **system cabling schematics**: you photograph or import a product,
mark its connection points (ports), then place products on multi-page drawing sheets and wire them
together. The output is an installation document with a title block, a pin map and a bill of materials.

It ships with a connector catalogue aimed at vehicle safety systems (camera, radar, ultrasonic sensor,
CAN, FAKRA, M12, Deutsch and so on), but any product with a picture and ports works.

Everything runs locally. There is no account, no backend and no telemetry.

## Features

- **Product editor**: import an image or PDF, crop and clean it, then place ports with direction,
  connector type, voltage, current, power and ground flags.
- **Libraries**: multiple local product libraries, with JSON import/export of a whole library or a single product.
- **Canvas**: grid snapping, curved, straight and orthogonal wires, auto-routing around devices, zones,
  text, comments, grouping, saved blocks and a minimap.
- **Port details**: add a connector picture and a pin table (pin, wire colour, function) to any port.
  Double-click a port on the sheet and choose *Detayı sayfada göster* to place a movable, resizable card
  that appears in exports.
- **Languages**: Turkish and English. *App settings* sets the interface language. *Project settings → Document
  language* sets the language of the title block, parts table, port cards and exports. Text you typed is not translated.
- **Junctions**: right-click a cable and choose *Add junction* (*Birleşme noktası ekle*), or click a cable while drawing from a
  port, to split and join cables at a movable point. Port compatibility warnings are not checked through junctions.
- **Pages**: multiple sheets per project, A3/A4/A6 in portrait or landscape, with a title block and technical notes.
- **Sheet layout**: drag the title block and the parts list where you want them. The **Layout** panel sets paper
  size, orientation and what the sheet shows; **Auto arrange** puts everything back.
- **Undo/redo and snapshots**: checkpoint history of up to 50 steps, plus named snapshots.
- **Saving**: projects autosave to IndexedDB and appear on the welcome screen. A `.weave` file
  (JSON) can be saved and opened with Ctrl+S.
- **Exports**: PNG of the sheet, BOM as CSV (opens correctly in Excel), and a pin map table.
- **AI (optional)**: schematic review and BOM-from-image extraction via Google Gemini. Enter your own
  API key under *App Settings → AI*. The key stays on the device and is never bundled into the build.

## 3D models

An assembly sent from SolidCraft arrives as one model per part plus the whole assembly, grouped under its name
in 3D models with a parts list (`Plate × 2`). Open any part and press **Create drawing** for its own drawing.
**Create assembly drawing** on that group makes one sheet: the assembled view, an exploded view, balloons and a
parts list. Drag a part to move it in the view plane; hidden lines are recomputed when you let go. Drag a balloon
to place it. The sheet follows the models: a part sent again keeps its place and a new part appears. A part that is no longer
in the sent assembly is removed. If it has ports or its own drawing, it stays as a separate model instead.
Two designs sent under one name are taken as one assembly: the later one replaces the earlier one.

Parts are in assembly coordinates, so a part placed turned in the assembly is also turned in its own drawing.

Drop a `.step`, `.stp`, `.sc` (SolidCraft) or `.f3d` (Fusion) file on the window, or use **3D Part workspace > Open model**.
`.sc` and `.f3d` are converted by SolidCraft's command line tool, so they need the desktop app and SolidCraft in
`~/Applications` (or `SOLIDCRAFT_CLI`). `.f3d` has not been tried with a real file yet.

- In SolidCraft, the **Send to Weave** plugin puts the open design into the open Weave project
  (install: `solidcraft-plugin/README.md`). Sending it again updates the model.
- You can also add a STEP file by hand: **3D** in the toolbar, then **Open model**.
- Desktop and browser only. Direct sending needs the desktop app.
- Weave 0.2.0 may drop 3D models if it saves a newer project.

**Ports and schematic parts:** in the 3D Part workspace, press **Add port** and click the surface to mark connection points.
Pick a view and press **Create schematic part**: Weave takes a picture of that view and puts the ports that face
the viewer on it. The part opens in the product editor (set port type, connector, direction), then lives in the
library like any other part. Ports are kept with the model, so you can make a part from another view later.

## Drawings

- **Part drawing** in the 3D Part workspace adds a sheet with front, top, left side and isometric views, overall sizes
  and hole diameters. First angle (ISO) by default; third angle is a setting on the sheet.
- Drag views and dimensions. **Dimension** (key D): click an edge, a circle or two points, move to choose
  horizontal, vertical or aligned, click to place; a second edge gives the distance (parallel) or the angle;
  an arc gives its radius. Esc ends. Delete removes the selected one.
- Select a dimension to type its own text, a prefix or suffix, limit deviations (`60 +0.1/-0.05`), and for holes a
  thread (`M8×1.25`) and depth (`↧12`). **Note** (key N): click the point, then where the text goes; the text is
  edited in the bar. Pick a material to print the mass (from the model volume). The title block takes the part name.
- **DXF** button: all lines, dimensions and notes at true size (1:1), lower left corner at 0,0, on layers
  VISIBLE, HIDDEN, CENTER, DIM, NOTE. Hatching is not exported. R12 format; read back with ezdxf without errors.
- **Half section**: switch it on next to the Section tool; the right half of the view is cut, the left stays outside.
- A dimension whose point no longer exists after a model update is shown red as "detached".
- **Section:** drag a cutting line across a view (a click gives a horizontal one); the line snaps to hole centres and can be
  dragged. **Detail:** drag a circle on a view. Select the new view and press Delete to remove it.
  Changing paper size or projection lays the sheet out again.
- Fit classes (H7, g6…) on a length or diameter give their ISO 286 deviations (sizes over 3 up to 400 mm; other classes: type the deviations).
- Surface finish symbols, chamfer dimensions (`2×45°`, placed on a slanted edge) and metric threads drawn on their holes (ISO 6410).
- DXF includes the section hatching on a `HATCH` layer.

- Dimension types: single, chain, baseline and ordinate (pick two points, place, then click further points).
- Datum features and GD&T control frames with the 14 ISO 1101 symbols.
- Stepped sections: turn on **Stepped**, click the points the cut passes through, press Enter.

- **Unfold** lays a bent sheet part flat: outline, holes, bend lines, a K factor per drawing and a 1:1 DXF for cutting.
  Bends need a radius; cones and formed features are not unfolded.
- Page templates (Project settings): save the company, title block and sheet settings; one can start new projects.

## Adding a product from a PDF

A vector PDF opens as separate objects, not as pixels: click a line or a word (or drag a box) and delete it,
**Delete all text**, **Select similar** (same colour and width), crop to the selection, rotate, and measure a known
length to set the real width. The picture is saved as SVG, so it stays sharp at any zoom. A scanned PDF, or
**Pixel editor**, gives the old eraser and part-list scan.

Press **P** (or **Make port**) to turn the picked line, box, circle or text into a port. **Arrow keys** set the
direction of picked ports, and on the port screen of the open, last added or pointed-at port.

A PDF that also draws the connector side of the device can give it a **port view**: box-select that part and press
**Make port view**. Each picture keeps its own port positions; on a sheet the part's properties offer
**Normal / Port view**. Drawings from a PDF are drawn white on the dark theme.

## General diagrams

The library panel has a **Shapes** palette (rectangle, start/end, decision, ellipse, data, preparation, database,
document). Drag or click a shape, double-click it to type, set text, fill and line colour in the properties panel.
Lines between shapes snap to four ports per shape and end in an arrow. Shapes are not numbered and not in the BOM.

## Data tables

Project settings > **Data tables** takes Excel (`.xlsx`, first sheet) and CSV files; the first row names the columns.
Bind a shape or part to a row in its properties (**Data**), and `{Column name}` in its text shows that row's value.
**Refresh** reads a changed file again; rows are matched by the key column. No outside service is used.

Calibration from a line: in the PDF object editor pick one line (or box), press "Çizgiyle ölçekle", type its real length in mm. A straight line gives its exact length, any other shape the longer side of its box.

Several views per part: a library part can have any number of other pictures (`ProductTemplate.views`; old parts with one `portView` read as the view `port`). In the PDF editor make each from the picked objects ("Port görünümü yap", then "Başka görünüm yap"); in the part editor add one from an image ("Resim ekle") and name it. The ports belong to the part: every view only says where each port lies on it, and a port not yet on a view waits as a chip to be placed. On the sheet each view is its own part `<id>#<view id>` (`utils/portView.ts`).

Port view on the sheet: right-click a part that has views → "Yanına ekle: <view>" places that view beside it. It is the same device: it shows the device's number, is not flagged as a duplicate and is not listed again in the parts list (`ProductInstance.viewOf`). "Şuna çevir: <view>" instead swaps the picture in place.

## Library: category, manufacturer, tags

The parts list on the sheet gets a MANUFACTURER column when any listed part has one; the CSV export gets manufacturer and category columns then. Every library part can have a category, a manufacturer and tags. Set them in the part editor, or quickly from the part's menu in the library ("Kategori ve etiketler"), where the name can be changed too. The library panel has a search box (name, model, description, category, manufacturer, tags), tag buttons that narrow the list, and a "group by" choice (category or manufacturer). Code: `src/utils/libraryInfo.ts`, `src/components/editor/PartInfoFields.tsx`.

## Live collaboration (desktop app)

Several people on the same office network can work on one project at once. Top bar → people icon. One computer starts a session and shows an address and a 6-digit code; the others join with them and get the project as a new project of their own. Changes travel as small edits (last write wins per field), so two people changing different things never overwrite each other. The host's computer is the server: no outside service, nothing leaves the network. Limits: the traffic is not encrypted (use a trusted network), only local network addresses are accepted, undo is off during a session, and the session ends when the host leaves. Code: `src/collab/` (merge logic, hook), `electron/collab.ts` (server and client).

Shapes from a table: with a table in the project, the ribbon (Check group) has "Tablodan şekil": one shape per row, in a grid below the sheet's content, each bound to its row (text such as `{Kod} {Ad}`). Rows with an empty or repeated key are skipped; at most 300 per run. Code: `src/utils/bulkShapes.ts`.

## Getting started

Requires Node.js 20+ and pnpm 9.

```bash
pnpm install
pnpm dev          # http://localhost:3004
```

| Script | Purpose |
|---|---|
| `pnpm build` | Production web build to `dist/` |
| `pnpm typecheck` | `tsc --noEmit` |
| `pnpm test` | Unit tests (Vitest) |
| `pnpm test:e2e` | Browser UI tests (Playwright, `tests/e2e/`). Set `PLAYWRIGHT_CHROMIUM_PATH=/usr/bin/chromium` to use a system Chromium |
| `pnpm electron:dev` / `pnpm electron:build` | Desktop app (Electron) |
| `pnpm mobile:build` | Build and sync Capacitor Android/iOS projects |

## Desktop app (Linux)

Weave ships as an Electron desktop app that runs fully offline. Projects and libraries are
stored per user in `~/.config/weave` (IndexedDB), so they survive restarts and updates.

```bash
scripts/install-linux.sh              # builds if needed, installs to ~/.local/opt/Weave + menu entry
scripts/install-linux.sh --uninstall  # removes the app, keeps your projects
scripts/install-linux.sh --purge      # removes the app and all saved data
```

Installers on the releases page: `.deb` (Debian/Ubuntu: `sudo apt install ./Weave-*.deb`), `.pacman`
(Arch: `sudo pacman -U Weave-*.pacman`), the Windows `.exe` and the macOS `.dmg`. The `.AppImage` runs without
installing. All of them update themselves from the app (`.deb` and `.pacman` ask for your password).

`pnpm desktop:build` builds the Linux files. For Windows (`nsis`) and macOS (`dmg`) run `electron-builder`
on that platform. `pnpm test:desktop` launches the
real app twice and verifies that data persists across restarts.

## AI agents (desktop app)

Claude Code, Codex, OpenCode and other MCP clients can work on the open project: read it, place and wire parts,
add texts and zones, undo, take a screenshot and export a PDF. Turn it on in **Settings > Let AI agents connect**
and copy the line for your agent. The connection is off by default, accepts this computer only and needs the key
shown there. PDFs go to `~/Weave-Exports`.

## macOS

Download `Weave-*-mac-arm64.dmg` (Apple silicon) or `-mac-x64.dmg` (Intel) from the releases page and drag Weave
to Applications. The app is not signed by Apple, so the first start is blocked: open **System Settings > Privacy &
Security** and press **Open Anyway**. Later versions install from inside the app. They are signed with our own
certificate (secrets `MAC_CSC_P12`, `MAC_CSC_PASSWORD`); if it is replaced, Mac users have to download the DMG again.

## Keyboard shortcuts

| Key | Action |
|---|---|
| V / M / S / B | Select / Move / Scale / Box select |
| R / Alt+R | Manual route / Auto-route |
| Z / T / C | Zone / Text / Comment |
| Ctrl+Z / Ctrl+Y | Undo / Redo |
| Ctrl+C / Ctrl+V | Copy / Paste device |
| Ctrl+G / Ctrl+Shift+G | Group / Ungroup |
| Ctrl+S | Save project as `.weave` |
| Delete | Delete selection |

## Project layout

```
src/
├── App.tsx                 # Document state (pages, templates, metadata) and actions
├── components/
│   ├── Canvas.tsx          # Drawing surface
│   ├── canvas/             # Nodes, wires, zones, toolbars, minimap
│   ├── ProductEditor.tsx   # Image → product template with ports
│   ├── layout/             # App bar and ribbon, library panel, floating cards, page bar
│   └── modals/             # Settings, pin map, history, ...
├── hooks/
│   ├── useHistory.ts       # Checkpoint undo/redo + snapshots
│   └── useLibraryManager.ts# Local product libraries (localStorage)
├── services/
│   ├── projectStore.ts     # IndexedDB autosave / recent projects
│   └── geminiService.ts    # Optional AI features
├── utils/                  # Geometry, routing, BOM export
└── types/                  # Data model
```

## License

MIT
