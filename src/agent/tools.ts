import type { Connection, Page, ProductTemplate } from '../types';
import { validatePortCompatibility } from '../utils/canvasHelpers';
import { hasCable, pruneJunctions } from '../utils/junctions';

export interface AgentState {
  pages: Page[];
  activePageId: string;
  /** Project parts and library parts. */
  templates: ProductTemplate[];
  projectName: string;
  paper: { width: number; height: number };
}

export interface ToolOutcome {
  result: unknown;
  /** Set when the tool changed the document; the window makes this one undo step. */
  pages?: Page[];
  activePageId?: string;
}

type Args = Record<string, unknown>;

// arguments come from outside the app: everything is checked before it reaches the document
const number = (args: Args, key: string) => {
  const v = args[key];
  if (typeof v !== 'number' || !Number.isFinite(v) || Math.abs(v) > 100_000) throw new Error(`"${key}" must be a number`);
  return v;
};
const text = (args: Args, key: string, max = 2000) => {
  const v = args[key];
  if (typeof v !== 'string' || v.length > max) throw new Error(`"${key}" must be a text of at most ${max} characters`);
  return v;
};
const color = (args: Args, fallback: string) =>
  typeof args.color === 'string' && /^#[0-9a-f]{6}$/i.test(args.color) ? args.color : fallback;
const unlocked = <T extends { locked?: boolean }>(item: T) => {
  if (item.locked) throw new Error('that item is locked');
  return item;
};

export function runTool(state: AgentState, name: string, args: Args): ToolOutcome {
  const page = state.pages.find(p => p.id === state.activePageId) ?? state.pages[0];
  const part = (id: string) => state.templates.find(t => t.id === id);

  if (name === 'get_project') {
    return { result: {
      name: state.projectName,
      paper: state.paper,
      activePageId: page.id,
      pages: state.pages.map(p => ({ id: p.id, name: p.name, kind: p.drawing ? 'drawing' : 'schematic' })),
      page: {
        parts: page.instances.map(i => ({ id: i.id, templateId: i.templateId, name: part(i.templateId)?.name ?? '', x: i.x, y: i.y, ports: part(i.templateId)?.ports.map(p => p.id) ?? [] })),
        cables: page.connections.map(c => ({ id: c.id, from: { item: c.fromInstanceId, port: c.fromPortId }, to: { item: c.toInstanceId, port: c.toPortId }, label: c.label ?? '' })),
        zones: page.zones.map(({ id, label, x, y, width, height }) => ({ id, label, x, y, width, height })),
        texts: page.textNodes.map(({ id, content, x, y }) => ({ id, text: content, x, y })),
      },
    } };
  }
  if (name === 'list_parts') {
    const seen = new Set<string>();
    return { result: state.templates.filter(t => !seen.has(t.id) && seen.add(t.id)).map(t => ({
      templateId: t.id, name: t.name, modelNumber: t.modelNumber, width: t.width, height: t.height,
      ports: t.ports.map(({ id, label, type, connectorType, voltage }) => ({ id, label, type, connector: connectorType, voltage })),
    })) };
  }
  if (name === 'open_page') {
    const target = state.pages.find(p => p.id === args.pageId);
    if (!target) throw new Error('no such page');
    return { result: { activePageId: target.id }, activePageId: target.id };
  }

  if (page.drawing) throw new Error('the active page is a drawing; open a schematic page first');
  const changed = (patch: Partial<Page>, result: unknown = { ok: true }): ToolOutcome =>
    ({ result, pages: state.pages.map(p => p.id === page.id ? { ...p, ...patch } : p) });
  const id = () => crypto.randomUUID();

  switch (name) {
    case 'add_part': {
      const template = part(text(args, 'templateId'));
      if (!template) throw new Error('no such part; see list_parts');
      const item = {
        id: id(), templateId: template.id, x: number(args, 'x'), y: number(args, 'y'), width: template.width, height: template.height,
        labelConfig: { visible: true, fontSize: 14, color: '#ffffff', backgroundColor: '#000000', position: 'bottom' as const },
      };
      return changed({ instances: [...page.instances, item] }, { id: item.id });
    }
    case 'move_item': {
      const x = number(args, 'x'), y = number(args, 'y');
      for (const key of ['instances', 'zones', 'textNodes'] as const) {
        const items: { id: string; locked?: boolean }[] = page[key];
        const item = items.find(i => i.id === args.id);
        if (!item) continue;
        unlocked(item);
        return changed({ [key]: items.map(i => i === item ? { ...i, x, y } : i) });
      }
      throw new Error('no such item');
    }
    case 'delete_item': {
      const item = [...page.instances, ...page.connections, ...page.zones, ...page.textNodes].find(i => i.id === args.id);
      if (!item) throw new Error('no such item');
      unlocked(item);
      const connections = page.connections.filter(c => c !== item && c.fromInstanceId !== args.id && c.toInstanceId !== args.id);
      return changed({
        instances: page.instances.filter(i => i !== item), zones: page.zones.filter(i => i !== item),
        textNodes: page.textNodes.filter(i => i !== item), connections,
        junctions: page.junctions && pruneJunctions(page.junctions, connections),
      });
    }
    case 'connect': {
      const end = (key: 'from' | 'to') => {
        const e = (args[key] ?? {}) as { item?: unknown; port?: unknown };
        const item = page.instances.find(i => i.id === e.item);
        const port = item && part(item.templateId)?.ports.find(p => p.id === e.port);
        if (!item || !port) throw new Error(`"${key}": no such part or port; see get_project`);
        return { instanceId: item.id, portId: port.id, port };
      };
      const from = end('from'), to = end('to');
      if (from.instanceId === to.instanceId && from.portId === to.portId) throw new Error('a port cannot be connected to itself');
      const problems = validatePortCompatibility(from.port, to.port);
      if (problems.length) throw new Error(problems.join('; '));
      if (hasCable(page.connections, from, to)) throw new Error('these ports are already connected');
      const cable: Connection = {
        id: id(), fromInstanceId: from.instanceId, fromPortId: from.portId, toInstanceId: to.instanceId, toPortId: to.portId,
        label: args.label === undefined ? '' : text(args, 'label', 100), color: color(args, '#6366f1'),
      };
      return changed({ connections: [...page.connections, cable] }, { id: cable.id });
    }
    case 'add_text': {
      const node = { id: id(), content: text(args, 'text'), x: number(args, 'x'), y: number(args, 'y'), fontSize: 16, color: color(args, '#6366f1') };
      return changed({ textNodes: [...page.textNodes, node] }, { id: node.id });
    }
    case 'add_zone': {
      const zone = {
        id: id(), label: text(args, 'label', 100), x: number(args, 'x'), y: number(args, 'y'),
        width: number(args, 'width'), height: number(args, 'height'), color: color(args, '#3b82f6'),
      };
      return changed({ zones: [...page.zones, zone] }, { id: zone.id });
    }
    default:
      throw new Error('unknown tool');
  }
}
