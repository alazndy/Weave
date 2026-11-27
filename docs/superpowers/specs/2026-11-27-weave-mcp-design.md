# Weave MCP connection: design

Date: 2026-11-27. Status: waiting for user approval. Size: project.

## Intent
The user wants an AI agent to use Weave: "everything", through MCP.
The agent works on the **running app**. The user sees each change on screen and can undo it.

## Goals
- An agent can read, edit, view, save, and export what a user can in Weave (limits: "Not included").
- Changes appear at once, enter undo history, and are autosaved.
- Any MCP client can use it (Claude Code, Codex, OpenCode).

## Non-goals
- Editing `.weave` files while Weave is closed.
- Remote access from another machine.
- Windows and macOS in the first version (builder default: Linux first).

## Anti-goals (failure even if it works)
- A network port, or access while the user has not turned it on.
- Loss of user data that the user cannot undo and did not confirm.
- Secrets or megabytes of base64 images in tool output.

## Approaches
| Approach | Trade-off |
|---|---|
| 1. Local bridge: MCP program -> Unix socket -> Weave | No network port. Needs app changes and two parts. **Picked by the user.** |
| 2. MCP server inside Weave on localhost + token | One part, but opens a port reachable from a browser. |
| 3. Debug mode remote control (click automation) | Fast to try, fragile, any local program gets full control. |

## Parts
```
MCP client --stdio--> weave-mcp (Node) --socket--> main process --IPC--> renderer
```
1. **weave-mcp:** one bundled JS file, official TypeScript MCP SDK, stdio transport. It only translates tool calls
   to socket requests. It enforces no rules. Ship it outside `app.asar` (`extraResources`) so `node` can run it.
2. **Main process:** socket server, request validation, file access, screenshot/PDF help, protocol version check.
3. **Renderer command layer** (new folder `src/agent/`): runs one command at a time against current state.
   Prefer pure functions (state in, state out) so unit tests can cover them. Reuse existing handlers and utils.

## Security
- Setting "Allow agent access" in app settings. **Default: off.** Off means no socket exists.
- Socket: `$XDG_RUNTIME_DIR/weave/mcp.sock`; fallback: a folder in `userData`. Folder mode 0700, socket 0600.
  Remove a stale socket at start and the socket at quit.
- A visible toolbar badge shows access is on and a client is connected. One click turns access off.
- Validate every request against a schema in the main process. Limit message size.
- **Accepted risk:** another program running as the same user can connect while access is on.
- File paths (checked in the main process, after resolving symlinks): inside the home folder only;
  no hidden files or folders; allowed types only: read `.weave`, `.json`, `.png`, `.jpg`, `.jpeg`, `.webp`;
  write `.weave`, `.json`, `.pdf`, `.png`, `.csv`.
- The agent never reads or writes `geminiApiKey`.
- Log each changing command (name, time, result) to a local log. No file contents, no images.

## Confirmation rule
- A change that undo can revert: no dialog.
- A change that can lose data and that undo cannot revert: Weave shows a dialog and the user decides.
  The agent cannot answer it. No answer within 60 s means "no". Cases:
  - delete a library; delete a saved project;
  - import that replaces a library;
  - open a project whose products differ from library products with the same id (opening overwrites them);
  - overwrite an existing file;
  - create or open a project when it would push the oldest saved project out (limit: 20, `projectStore.ts`).
- MCP tools also carry read-only / destructive hints, so the client can ask for permission.

## Tools
| Tool | Does |
|---|---|
| `status` | app version, open project, active page, busy state |
| `get_project` | metadata and page list |
| `get_page` | items on one page, with ids |
| `list_templates` / `get_template` | products and ports; images left out |
| `list_libraries` / `list_saved_projects` | ids and names |
| `render_page` | PNG of one sheet, long side at most 1600 px; restores the view after |
| `edit_page` | list of operations: add, update, delete parts, cables, junctions, zones, texts, comments, port cards; group, lock, hide; auto route; clear page |
| `edit_project` | title block, revisions, custom fields, paper, scale (includes rescale) |
| `manage_pages` | add, duplicate, rename, move, delete, drawing number, parts table visibility |
| `edit_templates` | create, update, delete products and ports; images from a file path; save parts as a block |
| `manage_projects` | new, open (saved id or file), save to file, delete saved |
| `manage_libraries` | create, rename, switch, delete, import, export |
| `export` | PDF (all pages), PNG (one page), parts list CSV |
| `history` | undo, redo, create / list / restore snapshot |
| `app_settings` | theme, language, color palette |

### Behaviour
- One changing call = one undo step. `edit_page` validates all operations first; one error means no change.
- New items return their ids. An operation may refer to an item created earlier in the same call.
- Several clients may connect. Weave runs all commands one at a time, in order of arrival.
- A document language change uses the same default-text translation as the settings dialog.
- Deleting the open project is rejected (autosave would write it again).
- Cable between two ports: reject unknown ports. Return the same compatibility warnings as the UI.
- Reject with a clear "busy" reason during: PDF or image export, an open product editor or settings dialog,
  a mouse drag. Reason: saving a dialog or ending a drag would overwrite the agent's change.
- Welcome screen: only `status`, list tools, and new / open work.
- Errors say what to do next ("Weave is not running", "Turn on agent access in settings").

## Constraints found in the code
- Autosave is delayed 1.5 s and the timer is cancelled when the project changes. Save at once before new / open.
- Opening a project clears undo history and merges its templates into the active library.
- Switching a library replaces the templates the open drawing uses. Undo history is not cleared (from reading
  the code, not tested), so undo may write old templates into the new library. Clear history on switch; confirm
  the problem with a test first.
- Page rename has no undo checkpoint today. The command layer must add one.
- Exports download through the browser today. They must also return bytes so the main process can write a file.
- PDF and PNG export change theme, page, and selection, then restore them. The user sees a short flicker.
- Parts and projects embed base64 images (a real project file is 19 MB).

## Not included
- Gemini analysis and part extraction (sends data outside; the agent can analyse the data itself).
- Gemini API key, app update download / install, quit.
- Mouse-only view actions: zoom, pan, selection, grid view, collapsing panels.
- Copy / paste (use duplicate).

## Delivery order
1. Setting, socket, badge, weave-mcp, read tools, `render_page`.
2. `edit_page`, `edit_project`, `manage_pages`, `edit_templates`, `history`.
3. Projects, libraries, export, app settings, confirmation dialog.

## Done means
From Claude Code: open a project, fix the title block, add a cable, see it on screen, revert it with Ctrl+Z,
export a PDF. With access off, no socket exists and tools fail with a clear message.

## Tests
- Unit: command functions, path rules, request validation.
- Browser (Playwright): command layer against the app, undo, busy states.
- Desktop: real socket and MCP client; socket permissions; off by default.

## Left to the builder
Message format, file layout inside `src/agent/`, schema library, tool parameter shapes, dialog look.
New interface text needs Turkish and English.

Registering weave-mcp in an agent's configuration happens after install, with the user's approval.
