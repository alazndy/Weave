/** What agents see. Shared by the server (electron) and the window that runs the tools. */
const num = { type: 'number' } as const;
const str = { type: 'string' } as const;
const port = { type: 'object', properties: { item: str, port: str }, required: ['item', 'port'] } as const;

const tool = (name: string, description: string, properties: Record<string, unknown> = {}, required: string[] = []) =>
  ({ name, description, inputSchema: { type: 'object', properties, required } });

export const AGENT_TOOLS = [
  tool('get_project', 'The open Weave project: pages, and the items on the active page. Positions are sheet pixels, origin top left.'),
  tool('list_parts', 'Parts that can be placed, with their ports.'),
  tool('open_page', 'Make another page active. Edits go to the active page.', { pageId: str }, ['pageId']),
  tool('add_part', 'Place a part on the active page.', { templateId: str, x: num, y: num }, ['templateId', 'x', 'y']),
  tool('move_item', 'Move a part, zone or text.', { id: str, x: num, y: num }, ['id', 'x', 'y']),
  tool('delete_item', 'Delete a part (with its cables), cable, zone or text.', { id: str }, ['id']),
  tool('connect', 'Draw a cable between two ports.', { from: port, to: port, label: str, color: str }, ['from', 'to']),
  tool('add_text', 'Add a text to the active page.', { x: num, y: num, text: str }, ['x', 'y', 'text']),
  tool('add_zone', 'Add a named rectangle to the active page.', { x: num, y: num, width: num, height: num, label: str }, ['x', 'y', 'width', 'height', 'label']),
  tool('undo', 'Undo the last change.'),
  tool('screenshot', 'A picture of the Weave window.'),
  tool('export_pdf', 'Save the whole project as PDF into ~/Weave-Exports; returns the file path.'),
];
