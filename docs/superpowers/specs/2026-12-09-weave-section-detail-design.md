# Section and detail views (drawing delivery 2): design

Date: 2026-12-09. Status: approved in chat. Size: small change on the drawing page.

- **Section:** "horizontal section" or "vertical section", then click in the front, top, or left view. The line
  snaps to hole centres. A hatched view `A-A` is placed in free space. Dragging the line updates it.
- **Detail:** drag a circle on a view. An enlarged view `B (2:1)` appears, at twice the sheet scale by default.
- Letters are automatic. Both view types take dimensions; values stay true size. Delete removes a selected one.
- **Not now:** stepped, half, partial, or isometric sections.
- **Approach:** two more view types on the drawing page. A separate page or window would detach the line from its view.
- **Builder calls:** the section keeps the half behind the cutting line as seen along the arrows; no hidden lines
  in sections; dimensions in a section anchor to cut-face corners and detach if those move.

## Toolbar and one dimension tool (approved in chat, 2026-12-09)

- One **Dimension** tool (key `D`): click a straight edge, a circle, or two points; move the mouse to choose
  horizontal, vertical, or aligned; click to place. It stays on until `Esc`.
- One **Section** tool: the drag direction gives the cutting line direction; a plain click is horizontal.
- Icon toolbar with a one-line hint that says what to click next.
