# Weave UI redesign (Fusion-style layout)

## Intent
The user finds the tool bars and the library and layer panels tiring. They like the Fusion 360 layout.
Redesign the whole interface around it. The user also wants the title block and the page layout to be adjustable when needed.
Reference mockup: docs/superpowers/mockups/2026-12-10-ui-3-options.html, option 4.

## Goals
- One tool ribbon. Every tool has an icon and a name. Tools are grouped. Tooltips show the shortcut.
- A workspace selector: Schematic, 3D Part, Drawing. The ribbon shows only the tools of that workspace.
- No fixed side panel. The canvas uses the full width.
- Title block and page layout controls, on both schematic and drawing sheets.
- Nothing the user can do today gets lost.

## Non-goals
- Several projects open in tabs (the mockup shows two; only the open project name is shown).
- View cube, history timeline, marking menu.
- New drawing or wiring functions. Mobile layout changes (the phone layout stays as it is).

## Approaches
1 plain canvas with a bottom dock, 2 three modes with a fixed side panel, 3 command search only,
4 Fusion-style. The user chose 4.

## Layout
- App bar: library button, save, undo, redo, project name, shortcuts, settings (theme, language, app settings).
- Ribbon: workspace selector, then groups.

| Workspace | Groups and tools |
|---|---|
| Schematic | Create: part, zone, text, comment, manual route. Modify: select, pan, move, scale, box select, snap, auto route, group, ungroup, save block, clear. Check: AI check, pin map, history. Page: title block, layout. Output: PDF, image |
| 3D Part | Get: open model. Prepare: add port, make schematic part. Drawing: part drawing, assembly drawing |
| Drawing | Dimension: dimension, note. View: section, half section, detail, hidden lines. Page: title block, layout. Output: PDF, DXF |

- Group, ungroup, save block: disabled when nothing is selected (as today).
- Library panel: slides in from the left over the canvas. Closed by default. Everything in LeftSidebar's
  Library tab moves here. A part is added by click or drag, as today.
- Project items from LeftSidebar's Project tab: new/open/save/download/import go to a project menu on the
  app bar. Numbering and parts export go to the same menu. Paper and orientation go to the layout panel.
- Browser tree: top left, collapsible. Pages, and the layers of the active page with show/hide
  (everything in RightSidebar's Layers tab).
- Properties card: top right. Opens when something is selected, closes with the selection or its X
  (RightSidebar's Properties tab). On a drawing sheet it shows the dimension, note or sheet settings.
- Bottom: navigation bar (pan, zoom, fit, minimap off by default), then the page strip.

## Title block and page layout
- The user decided: the title block and the parts table keep their current design and functions
  (TitleBlock, BOMTable, adding rows to the table, resize handle). The mockup's boxes are placeholders.
  Only the controls around them are new.
- Title block panel: show or hide, size, and a button that opens today's project settings for the fields and logo.
- Layout panel: paper, orientation, frame on/off, title block on/off, parts list on/off, auto arrange.
- The title block and the parts list can be dragged on the sheet. "Snap to corner" puts them back.
  Position and visibility are saved in the project and used by PDF and image export.
- Default is as today: bottom right, visible. Old projects look the same.

## Delivery
Each step is complete and usable, with tests, before the next one starts.
1. App bar and ribbon replace the top toolbar, the left tool rail and the drawing tool bar.
2. Library panel, browser tree, properties card replace both side bars.
3. 3D Part workspace replaces the models dialog.
4. Title block and page layout panels, dragging.

## Constraints
- Keep the accessible names of controls, so the existing browser tests need only new paths to them.
- All text through i18n (Turkish and English). Light and dark themes. Keyboard shortcuts as today.
- Below 1200 px wide the ribbon groups collapse into their group menus. Nothing is cut off.
- Project files are untrusted: new fields are validated.

## Tests
Existing unit, browser and desktop tests pass (known failures in 06, 11-connection-editing and 21 are separate).
New browser tests per step: each workspace shows its tools; library opens and adds a part; properties card
follows the selection; title block position survives reload and appears in the PDF.
