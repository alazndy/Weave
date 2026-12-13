# Agent access: AI agents work on the open Weave window

Approved by the user on 2026-12-13 (approach A and the tool list).

## Intent
Claude Code, Codex, OpenCode and other MCP clients read and change the project that is open in the desktop app.
The user sees each change at once.

## Approaches
- **A (chosen): an MCP server inside the desktop app.** Live, one source of truth, undo works. Desktop only.
- B: agents edit the `.weave` file. Not live; clashes with unsaved work.
- C: agents click the screen. Slow and breaks easily.

## Design
- `electron/agentServer.ts`: MCP over streamable HTTP (JSON replies, no sessions) on `127.0.0.1:47800/mcp`.
  Hand written (initialize, ping, tools/list, tools/call); the SDK would add many dependencies.
- `src/agent/tools.ts`: pure functions on the open pages. The window applies the result with the normal
  undo checkpoint. Each change is one undo step.
- Tools: get_project, list_parts, open_page, add_part, move_item, delete_item, connect, add_text, add_zone,
  undo, screenshot, export_pdf (writes to `~/Weave-Exports/`, the agent cannot choose the folder).

## Security
Off by default. Loopback only. Bearer token (random, kept in the app's data folder). Requests with an `Origin`
header or a foreign `Host` are refused (web pages, DNS rebinding). Body limit 1 MB. Arguments are checked in the
window. Locked items are not changed. Drawing pages are not changed.

## Not in this version
Web and mobile builds; editing parts, ports, title block or 3D models; several windows.
