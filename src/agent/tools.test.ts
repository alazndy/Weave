import { describe, expect, it } from 'vitest';
import { runTool } from './tools';
import type { Page, ProductTemplate } from '../types';

const port = (id: string, type: 'input' | 'output') => ({ id, label: id, x: 0, y: 50, type, connectorType: 'USB' as const });
const templates = [
  { id: 'cam', name: 'Camera', imageUrl: '', width: 100, height: 50, ports: [port('out', 'output')] },
  { id: 'mon', name: 'Monitor', imageUrl: '', width: 100, height: 50, ports: [port('in', 'input')] },
] as unknown as ProductTemplate[];
const page = (id: string, extra: Partial<Page> = {}): Page =>
  ({ id, name: id, order: 1, instances: [], connections: [], zones: [], textNodes: [], comments: [], ...extra });
const state = (pages = [page('p1')]) => ({ pages, activePageId: 'p1', templates, projectName: 'Demo', paper: { width: 1000, height: 700 } });

/** Runs tools one after another, feeding each the pages the last one left. */
const run = (steps: [string, Record<string, unknown>][], start = state()) =>
  steps.reduce((acc, [name, args]) => {
    const out = runTool(acc.state, name, args);
    return { state: { ...acc.state, pages: out.pages ?? acc.state.pages, activePageId: out.activePageId ?? acc.state.activePageId }, result: out.result as any };
  }, { state: start, result: undefined as any });
const two = run([['add_part', { templateId: 'cam', x: 10, y: 20 }], ['add_part', { templateId: 'mon', x: 300, y: 20 }]]).state;
const [cam, mon] = two.pages[0].instances;

describe('agent tools', () => {
  it('places parts and reports them with their ports', () => {
    const out = runTool(two, 'get_project', {}).result as any;
    expect(out.page.parts).toEqual([
      { id: cam.id, templateId: 'cam', name: 'Camera', x: 10, y: 20, ports: ['out'] },
      { id: mon.id, templateId: 'mon', name: 'Monitor', x: 300, y: 20, ports: ['in'] },
    ]);
    expect(runTool(two, 'get_project', {}).pages).toBeUndefined();
    expect((runTool(two, 'list_parts', {}).result as any)[0]).toMatchObject({ templateId: 'cam', ports: [{ id: 'out', type: 'output' }] });
  });
  it('connects compatible ports once', () => {
    const args = { from: { item: cam.id, port: 'out' }, to: { item: mon.id, port: 'in' } };
    const wired = run([['connect', args]], two).state;
    expect(wired.pages[0].connections).toHaveLength(1);
    expect(() => runTool(wired, 'connect', args)).toThrow(/already/);
    expect(() => runTool(two, 'connect', { from: args.from, to: { item: mon.id, port: 'nope' } })).toThrow(/port/);
    expect(() => runTool(two, 'connect', { from: args.from, to: args.from })).toThrow(/itself/);
  });
  it('moves and deletes, taking the cables along', () => {
    const wired = run([['connect', { from: { item: cam.id, port: 'out' }, to: { item: mon.id, port: 'in' } }]], two).state;
    const moved = run([['move_item', { id: cam.id, x: 50, y: 60 }]], wired).state;
    expect(moved.pages[0].instances[0]).toMatchObject({ x: 50, y: 60 });
    const gone = run([['delete_item', { id: cam.id }]], wired).state.pages[0];
    expect([gone.instances.length, gone.connections.length]).toEqual([1, 0]);
  });
  it('adds texts and zones', () => {
    const p = run([['add_text', { x: 1, y: 2, text: 'hi' }], ['add_zone', { x: 0, y: 0, width: 50, height: 40, label: 'Cab' }]]).state.pages[0];
    expect(p.textNodes[0]).toMatchObject({ content: 'hi', x: 1, y: 2 });
    expect(p.zones[0]).toMatchObject({ label: 'Cab', width: 50 });
  });
  it('switches pages', () => {
    expect(runTool(state([page('p1'), page('p2')]), 'open_page', { pageId: 'p2' }).activePageId).toBe('p2');
    expect(() => runTool(state(), 'open_page', { pageId: 'x' })).toThrow(/page/);
  });
  it('rejects bad input and leaves locked items and drawing pages alone', () => {
    expect(() => runTool(state(), 'add_part', { templateId: 'x', x: 0, y: 0 })).toThrow(/part/);
    expect(() => runTool(state(), 'add_part', { templateId: 'cam', x: '0', y: 0 })).toThrow(/number/);
    expect(() => runTool(state(), 'add_part', { templateId: 'cam', x: 1e12, y: 0 })).toThrow(/number/);
    expect(() => runTool(state(), 'add_text', { x: 0, y: 0, text: 'a'.repeat(5000) })).toThrow(/text/);
    const locked = state([page('p1', { instances: [{ ...cam, locked: true }] })]);
    expect(() => runTool(locked, 'move_item', { id: cam.id, x: 0, y: 0 })).toThrow(/locked/);
    expect(() => runTool(locked, 'delete_item', { id: cam.id })).toThrow(/locked/);
    const drawing = state([page('p1', { drawing: {} as Page['drawing'] })]);
    expect(() => runTool(drawing, 'add_text', { x: 0, y: 0, text: 'a' })).toThrow(/drawing/);
  });
});
