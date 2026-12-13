// @vitest-environment node
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import http from 'node:http';
import { startAgentServer } from './agentServer';

const token = 'secret-token';
let server: http.Server;
let port: number;

beforeAll(async () => {
  server = await startAgentServer({
    port: 0, token,
    call: async (name, args) => {
      if (name === 'screenshot') return { image: 'aGk=' };
      if (name === 'get_project') return { got: args };
      throw new Error('no such part');
    },
  });
  port = (server.address() as { port: number }).port;
});
afterAll(() => { server.close(); });

const send = (body: unknown, headers: Record<string, string> = {}, method = 'POST') =>
  new Promise<{ status: number; body: any }>((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port, path: '/mcp', method,
      headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json', ...headers } }, res => {
      let text = '';
      res.on('data', d => (text += d));
      res.on('end', () => resolve({ status: res.statusCode!, body: text ? JSON.parse(text) : null }));
    });
    req.on('error', reject);
    req.end(typeof body === 'string' ? body : JSON.stringify(body));
  });
const rpc = (method: string, params?: unknown) => send({ jsonrpc: '2.0', id: 1, method, params });

describe('agent server', () => {
  it('speaks the MCP handshake', async () => {
    const init = await rpc('initialize', { protocolVersion: '2025-06-18' });
    expect(init.body.result).toMatchObject({ protocolVersion: '2025-06-18', capabilities: { tools: {} }, serverInfo: { name: 'weave' } });
    expect((await send({ jsonrpc: '2.0', method: 'notifications/initialized' })).status).toBe(202);
    const names = (await rpc('tools/list')).body.result.tools.map((t: { name: string }) => t.name);
    expect(names).toEqual(['get_project', 'list_parts', 'open_page', 'add_part', 'move_item', 'delete_item', 'connect', 'add_text', 'add_zone', 'undo', 'screenshot', 'export_pdf']);
  });
  it('runs a tool and returns text, images and errors', async () => {
    expect((await rpc('tools/call', { name: 'get_project', arguments: { a: 1 } })).body.result.content).toEqual([{ type: 'text', text: '{"got":{"a":1}}' }]);
    expect((await rpc('tools/call', { name: 'screenshot' })).body.result.content).toEqual([{ type: 'image', data: 'aGk=', mimeType: 'image/png' }]);
    expect((await rpc('tools/call', { name: 'add_part' })).body.result).toEqual({ isError: true, content: [{ type: 'text', text: 'no such part' }] });
    expect((await rpc('tools/call', { name: 'rm -rf' })).body.error.code).toBe(-32602);
  });
  it('refuses strangers', async () => {
    const list = { jsonrpc: '2.0', id: 1, method: 'tools/list' };
    expect((await send(list, { authorization: 'Bearer wrong' })).status).toBe(401);
    expect((await send(list, { authorization: '' })).status).toBe(401);
    expect((await send(list, { origin: 'http://evil.example' })).status).toBe(403);
    expect((await send(list, { host: 'evil.example' })).status).toBe(403);
    expect((await send('', {}, 'GET')).status).toBe(405);
    expect((await send('not json')).status).toBe(400);
    expect((await send('x'.repeat(1_100_000)).catch(() => ({ status: 413 }))).status).toBe(413);
  });
  it('listens on this computer only', () => expect((server.address() as { address: string }).address).toBe('127.0.0.1'));
});
