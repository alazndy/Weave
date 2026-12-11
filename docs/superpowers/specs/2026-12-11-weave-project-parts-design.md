# Project parts, separate from the library

Date: 2026-12-11. Approved by the user.

## Problem
One list is both the active library and the parts of the open project. So: switching library makes
devices vanish, opening a file writes into the library, and a `.weave` file carries the whole library.

## Design
Two lists. The **library** is what the library panel shows. The **project parts** are copies of the
parts the drawing uses. Canvas, tables, PDF, pin map, history and files read the project parts only.

- A part placed on a sheet is copied into the project parts.
- Editing a library part (or a port on a placed device) changes both copies, as today.
- Deleting a library part, or switching library, leaves placed devices.
- Opening a file never changes the library. "Add project parts to my library" adds only missing ids.
- Saving writes only the parts that are used. Old files still open; unused parts in them are dropped
  at the next save.
- Undo and snapshots cover the project, not the library.
- A used part that the project lacks (old broken autosave, paste between projects) is taken from the
  library.

## Approaches
- Fill only missing parts from the file: less work, but files still carry the whole library.
- Frozen project copies with an "update from library" button: safer, one extra step per fix.
- **Chosen:** two lists, library edits followed by the open project.
