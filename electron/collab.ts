import http from 'node:http';
import os from 'node:os';
import { randomBytes, randomInt, timingSafeEqual } from 'node:crypto';

/**
 * Live work on one project from several computers on the same network.
 * One computer hosts: a small HTTP server that relays what each person changes to the others.
 * Everyone, the host too, joins as a client: `POST /join` with the code, `GET /events` (server-sent
 * events) to listen, `POST /send` to speak. The project data never leaves the local network.
 */
export interface Peer { id: string; name: string; color: string; host: boolean }
export type Message = { t: string; [key: string]: unknown };

const COLORS = ['#ef4444', '#3b82f6', '#22c55e', '#f59e0b', '#a855f7', '#14b8a6', '#ec4899', '#84cc16'];
const MAX_BODY = 256 * 1024 * 1024; // a whole project with its 3D models goes through here once, on joining
const MAX_PEERS = 16;
const MAX_WRONG_CODES = 8;

const same = (a: string, b: string) => {
  const x = Buffer.from(a), y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
};

interface Member extends Peer { token: string; res?: http.ServerResponse }

export interface CollabServer {
  port: number;
  code: string;
  /** Addresses other computers can reach this one by. */
  addresses: string[];
  stop(): void;
}

export const localAddresses = () => Object.values(os.networkInterfaces()).flat()
  .filter((i): i is os.NetworkInterfaceInfo => !!i && i.family === 'IPv4' && !i.internal).map(i => i.address);

export function startCollabServer({ hostKey, port = 0 }: { hostKey: string; port?: number }): Promise<CollabServer> {
  const code = String(randomInt(0, 1_000_000)).padStart(6, '0');
  const members = new Map<string, Member>();
  let wrongCodes = 0;

  const emit = (m: Member, message: Message) => m.res?.write(`data: ${JSON.stringify(message)}\n\n`);
  const others = (id: string) => [...members.values()].filter(m => m.id !== id && m.res);
  const peers = () => [...members.values()].filter(m => m.res).map(({ id, name, color, host }): Peer => ({ id, name, color, host }));

  const server = http.createServer((req, res) => {
    const reply = (status: number, body?: unknown) => {
      res.writeHead(status, body === undefined ? {} : { 'content-type': 'application/json' });
      res.end(body === undefined ? undefined : JSON.stringify(body));
    };
    const url = new URL(req.url ?? '/', 'http://x');
    const member = () => [...members.values()].find(m => same(m.token, url.searchParams.get('token') ?? ''));

    if (req.method === 'GET' && url.pathname === '/events') {
      const me = member();
      if (!me || me.res) return reply(401);
      res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store', connection: 'keep-alive' });
      me.res = res;
      const ping = setInterval(() => res.write(': ping\n\n'), 15000);
      req.on('close', () => {
        clearInterval(ping);
        if (!members.delete(me.id)) return;
        others(me.id).forEach(o => emit(o, { t: 'peer-leave', id: me.id }));
        if (me.host) { members.forEach(m => emit(m, { t: 'closed' })); members.forEach(m => m.res?.end()); members.clear(); }
      });
      emit(me, { t: 'welcome', id: me.id, peers: peers() });
      others(me.id).forEach(o => emit(o, { t: 'peer-join', peer: { id: me.id, name: me.name, color: me.color, host: me.host } }));
      // the project comes from the host, whose copy is the one everybody starts from
      if (!me.host) [...members.values()].filter(m => m.host).forEach(h => emit(h, { t: 'need-state', for: me.id }));
      return;
    }
    if (req.method !== 'POST' || (url.pathname !== '/join' && url.pathname !== '/send')) return reply(404);

    const chunks: Buffer[] = [];
    let size = 0;
    req.on('data', (chunk: Buffer) => {
      if (res.writableEnded) return;
      size += chunk.length;
      if (size > MAX_BODY) { reply(413); req.destroy(); return; }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (res.writableEnded) return;
      let body: any;
      try { body = JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch { return reply(400); }

      if (url.pathname === '/join') {
        const asHost = typeof body?.hostKey === 'string' && same(body.hostKey, hostKey);
        if (!asHost) {
          if (wrongCodes >= MAX_WRONG_CODES) return reply(429, { error: 'locked' });
          if (typeof body?.code !== 'string' || !same(body.code, code)) { wrongCodes++; return reply(403, { error: 'code' }); }
        }
        if (members.size >= MAX_PEERS) return reply(409, { error: 'full' });
        const id = randomBytes(6).toString('hex'), token = randomBytes(24).toString('hex');
        const name = String(body?.name ?? '').trim().slice(0, 40) || 'Weave';
        members.set(id, { id, token, name, host: asHost, color: COLORS[members.size % COLORS.length] });
        return reply(200, { id, token });
      }

      const me = member();
      if (!me) return reply(401);
      if (typeof body?.t !== 'string') return reply(400);
      if (body.t === 'ops' || body.t === 'cursor') others(me.id).forEach(o => emit(o, { ...body, from: me.id }));
      else if (body.t === 'state' && me.host) { const to = members.get(String(body.to)); if (to) emit(to, { t: 'state', data: body.data, clock: body.clock }); }
      else return reply(400);
      reply(204);
    });
  });
  // a computer going to sleep must not hold a connection for ever
  server.requestTimeout = 0;

  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, '0.0.0.0', () => {
      const bound = (server.address() as { port: number }).port;
      resolve({
        port: bound, code, addresses: localAddresses(),
        stop: () => { members.forEach(m => { emit(m, { t: 'closed' }); m.res?.end(); }); members.clear(); server.close(); server.closeAllConnections(); },
      });
    });
  });
}

/** Only a computer on a local network may be joined: a typed address is never sent out to the internet. */
export function localTarget(address: string): { host: string; port: number } | null {
  const m = /^([A-Za-z0-9.-]+):(\d{1,5})$/.exec(address.trim());
  if (!m) return null;
  const [, host, port] = m;
  if (Number(port) < 1 || Number(port) > 65535) return null;
  const ip = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(host);
  if (ip) {
    const [a, b] = [Number(ip[1]), Number(ip[2])];
    const ok = [ip[1], ip[2], ip[3], ip[4]].every(x => Number(x) <= 255) && (a === 10 || a === 127 || (a === 192 && b === 168) || (a === 172 && b >= 16 && b <= 31) || (a === 169 && b === 254));
    return ok ? { host, port: Number(port) } : null;
  }
  // a computer name on the office network: one word, or `.local`
  return /^[A-Za-z0-9-]+(\.local)?$/i.test(host) ? { host, port: Number(port) } : null;
}

export interface Connection {
  id: string;
  send(message: Message): Promise<void>;
  close(): void;
}

export interface ConnectOptions {
  host: string; port: number; name: string; code?: string; hostKey?: string;
  onMessage: (message: Message) => void;
  /** The line to the host broke or was closed. */
  onEnd: () => void;
}

/** Joins a host; rejects with `Error('code' | 'locked' | 'full' | 'unreachable')`. */
export async function connect(o: ConnectOptions): Promise<Connection> {
  const agent = new http.Agent({ keepAlive: true, maxSockets: 1 });
  const call = (method: string, path: string, body?: unknown) => new Promise<{ status: number; json: any }>((resolve, reject) => {
    const payload = body === undefined ? undefined : Buffer.from(JSON.stringify(body));
    const req = http.request({ host: o.host, port: o.port, path, method, agent: path.startsWith('/events') ? undefined : agent,
      headers: payload ? { 'content-type': 'application/json', 'content-length': payload.length } : {}, timeout: 15000 }, res => {
      const parts: Buffer[] = [];
      res.on('data', (c: Buffer) => parts.push(c));
      res.on('end', () => { const text = Buffer.concat(parts).toString('utf8'); resolve({ status: res.statusCode ?? 0, json: text ? JSON.parse(text) : undefined }); });
    });
    req.on('timeout', () => req.destroy(new Error('timeout')));
    req.on('error', reject);
    req.end(payload);
  });

  const joined = await call('POST', '/join', { name: o.name, code: o.code, hostKey: o.hostKey }).catch(() => { throw new Error('unreachable'); });
  if (joined.status !== 200) throw new Error(joined.json?.error ?? 'unreachable');
  const { id, token } = joined.json as { id: string; token: string };

  let closed = false;
  const finish = () => { if (closed) return; closed = true; agent.destroy(); o.onEnd(); };
  const events = http.request({ host: o.host, port: o.port, path: `/events?token=${token}`, method: 'GET' }, res => {
    if (res.statusCode !== 200) { finish(); return; }
    res.setEncoding('utf8');
    let buffer = '';
    res.on('data', (chunk: string) => {
      buffer += chunk;
      for (let end = buffer.indexOf('\n\n'); end >= 0; end = buffer.indexOf('\n\n')) {
        const block = buffer.slice(0, end);
        buffer = buffer.slice(end + 2);
        const data = block.split('\n').filter(l => l.startsWith('data: ')).map(l => l.slice(6)).join('\n');
        if (!data) continue;
        try { o.onMessage(JSON.parse(data)); } catch (error) { console.error('collab: bad message', error); }
      }
    });
    res.on('end', finish);
    res.on('error', finish);
  });
  events.on('error', finish);
  events.end();

  // one request after the other, so what was said first arrives first
  let queue: Promise<unknown> = Promise.resolve();
  return {
    id,
    send: message => (queue = queue.then(async () => {
      const r = await call('POST', `/send?token=${token}`, message);
      if (r.status >= 400) throw new Error(`send failed: ${r.status}`);
    })).then(() => undefined, error => { finish(); throw error; }),
    close: () => { closed = true; events.destroy(); agent.destroy(); void call('POST', '/send?token=' + token, { t: 'bye' }).catch(() => undefined); },
  };
}
