// @vitest-environment node
import { afterEach, describe, expect, it } from 'vitest';
import { connect, localTarget, startCollabServer, type CollabServer, type Message } from './collab';

let server: CollabServer;
const open: { close(): void }[] = [];
afterEach(() => { open.splice(0).forEach(c => c.close()); server?.stop(); });

const join = async (opts: { name: string; code?: string; hostKey?: string }) => {
  const got: Message[] = [];
  let ended = false;
  const c = await connect({ host: '127.0.0.1', port: server.port, ...opts, onMessage: m => got.push(m), onEnd: () => { ended = true; } });
  open.push(c);
  return { c, got, ended: () => ended };
};
const until = async (test: () => boolean) => { for (let i = 0; i < 100 && !test(); i++) await new Promise(r => setTimeout(r, 20)); expect(test()).toBe(true); };

describe('collab server', () => {
  it('relays ops and cursors to the others, and hands the host\'s state to the one who joined', async () => {
    server = await startCollabServer({ hostKey: 'hk' });
    const host = await join({ name: 'Host', hostKey: 'hk' });
    const guest = await join({ name: 'Guest', code: server.code });
    await until(() => host.got.some(m => m.t === 'need-state'));
    expect(host.got.find(m => m.t === 'need-state')).toMatchObject({ for: guest.c.id });
    expect(host.got.find(m => m.t === 'peer-join')).toMatchObject({ peer: { name: 'Guest', host: false } });

    await host.c.send({ t: 'state', to: guest.c.id, data: { pages: [] }, clock: 4 });
    await until(() => guest.got.some(m => m.t === 'state'));
    expect(guest.got.find(m => m.t === 'state')).toMatchObject({ data: { pages: [] }, clock: 4 });

    await guest.c.send({ t: 'ops', ops: [{ p: ['a'], v: 1, t: 1, c: 'x' }] });
    await until(() => host.got.some(m => m.t === 'ops'));
    expect(host.got.find(m => m.t === 'ops')).toMatchObject({ from: guest.c.id, ops: [{ v: 1 }] });
    expect(guest.got.some(m => m.t === 'ops')).toBe(false); // not echoed to the sender
  });

  it('refuses a wrong code and locks after too many', async () => {
    server = await startCollabServer({ hostKey: 'hk' });
    for (let i = 0; i < 8; i++) await expect(join({ name: 'x', code: i === 0 ? '' : 'nope' })).rejects.toThrow('code');
    await expect(join({ name: 'x', code: server.code })).rejects.toThrow('locked');
  });

  it('only the host may hand out the state, and nobody sends without joining', async () => {
    server = await startCollabServer({ hostKey: 'hk' });
    const guest = await join({ name: 'G', code: server.code });
    await expect(guest.c.send({ t: 'state', to: 'x', data: {} })).rejects.toThrow();
  });

  it('tells the guests when the host goes away', async () => {
    server = await startCollabServer({ hostKey: 'hk' });
    const host = await join({ name: 'H', hostKey: 'hk' });
    const guest = await join({ name: 'G', code: server.code });
    await until(() => host.got.some(m => m.t === 'peer-join'));
    host.c.close();
    await until(() => guest.got.some(m => m.t === 'closed'));
    await until(() => guest.ended());
  });
});

describe('addresses', () => {
  it('accepts local network addresses only', () => {
    expect(localTarget('192.168.1.20:4577')).toEqual({ host: '192.168.1.20', port: 4577 });
    expect(localTarget('10.0.0.5:80')).not.toBeNull();
    expect(localTarget('172.20.1.1:80')).not.toBeNull();
    expect(localTarget('OFIS-PC:4577')).not.toBeNull();
    expect(localTarget('ofis.local:4577')).not.toBeNull();
    for (const bad of ['8.8.8.8:80', '172.32.0.1:80', 'example.com:80', '192.168.1.1', '192.168.1.1:0', '192.168.1.1:70000', '192.168.300.1:80', 'http://192.168.1.1:80', '']) expect(localTarget(bad)).toBeNull();
  });
});
