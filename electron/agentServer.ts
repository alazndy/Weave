import http from 'node:http';
import { timingSafeEqual } from 'node:crypto';
import { AGENT_TOOLS } from '../src/agent/toolList';

const MAX_BODY = 1024 * 1024;

export interface AgentServerOptions {
  port: number;
  token: string;
  /** Runs a tool in the window; `{ image }` (base64 PNG) is returned to the agent as a picture. */
  call: (name: string, args: Record<string, unknown>) => Promise<unknown>;
}

const same = (a: string, b: string) => {
  const x = Buffer.from(a), y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
};

async function answer(method: string, params: any, call: AgentServerOptions['call']) {
  if (method === 'initialize') {
    return { result: {
      protocolVersion: typeof params?.protocolVersion === 'string' ? params.protocolVersion : '2025-06-18',
      capabilities: { tools: {} }, serverInfo: { name: 'weave', version: '1' },
    } };
  }
  if (method === 'ping') return { result: {} };
  if (method === 'tools/list') return { result: { tools: AGENT_TOOLS } };
  if (method !== 'tools/call') return { error: { code: -32601, message: 'Method not found' } };
  if (!AGENT_TOOLS.some(t => t.name === params?.name)) return { error: { code: -32602, message: 'Unknown tool' } };
  try {
    const out = await call(params.name, params.arguments ?? {}) as { image?: string } | undefined;
    return { result: { content: [out?.image
      ? { type: 'image', data: out.image, mimeType: 'image/png' }
      : { type: 'text', text: JSON.stringify(out ?? { ok: true }) }] } };
  } catch (error) {
    return { result: { isError: true, content: [{ type: 'text', text: (error as Error).message }] } };
  }
}

/** MCP over streamable HTTP, JSON replies only, on this computer only. */
export function startAgentServer({ port, token, call }: AgentServerOptions): Promise<http.Server> {
  const server = http.createServer((req, res) => {
    const reply = (status: number, body?: unknown) => {
      res.writeHead(status, body ? { 'content-type': 'application/json' } : {});
      res.end(body ? JSON.stringify(body) : undefined);
    };
    const local = (server.address() as { port: number }).port;
    // a web page (Origin) or a rebound DNS name (Host) must not reach the window
    if (req.headers.origin || ![`127.0.0.1:${local}`, `localhost:${local}`].includes(req.headers.host ?? '')) return reply(403);
    if (!same(req.headers.authorization ?? '', `Bearer ${token}`)) return reply(401);
    if (req.url !== '/mcp') return reply(404);
    if (req.method !== 'POST') return reply(405);
    const chunks: Buffer[] = [];
    let size = 0;
    req.on('data', (chunk: Buffer) => {
      if (res.writableEnded) return;
      size += chunk.length;
      if (size > MAX_BODY) return reply(413);
      chunks.push(chunk);
    });
    req.on('end', async () => {
      if (res.writableEnded) return;
      let message: any;
      try {
        message = JSON.parse(Buffer.concat(chunks).toString('utf8'));
      } catch {
        return reply(400, { jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } });
      }
      if (typeof message?.method !== 'string') return reply(400);
      if (message.id === undefined) return reply(202); // a notification
      reply(200, { jsonrpc: '2.0', id: message.id, ...await answer(message.method, message.params, call) });
    });
  });
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, '127.0.0.1', () => resolve(server));
  });
}
