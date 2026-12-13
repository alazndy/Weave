import { app, ipcMain, type BrowserWindow } from 'electron';
import { randomBytes, randomUUID } from 'node:crypto';
import * as fs from 'node:fs';
import * as path from 'node:path';
import type http from 'node:http';
import { startAgentServer } from './agentServer';

interface Config { enabled: boolean; port: number; token: string }

/** Lets AI agents on this computer work on the open window. Off until the user turns it on. */
export function setupAgentAccess(window: () => BrowserWindow | null) {
  const file = path.join(app.getPath('userData'), 'agent-access.json');
  const load = (): Config => {
    let saved: Partial<Config> = {};
    try { saved = JSON.parse(fs.readFileSync(file, 'utf8')); } catch { /* first run */ }
    return {
      enabled: saved.enabled === true,
      port: Number.isInteger(saved.port) && saved.port! >= 0 && saved.port! < 65536 ? saved.port! : 47800,
      token: typeof saved.token === 'string' && saved.token.length >= 32 ? saved.token : randomBytes(24).toString('hex'),
    };
  };
  const save = (c: Config) => fs.writeFileSync(file, JSON.stringify(c), { mode: 0o600 });

  let config = load();
  let server: http.Server | null = null;
  let error = '';
  const waiting = new Map<string, (reply: { ok: boolean; value: any }) => void>();

  ipcMain.on('weave:agent-result', (event, id: string, ok: boolean, value: unknown) => {
    if (event.sender === window()?.webContents) waiting.get(id)?.({ ok: ok === true, value });
  });

  const call = async (name: string, args: Record<string, unknown>) => {
    const win = window();
    if (!win) throw new Error('the Weave window is closed');
    if (name === 'screenshot') return { image: (await win.webContents.capturePage()).toPNG().toString('base64') };
    const id = randomUUID();
    const value = await new Promise<any>((resolve, reject) => {
      const timer = setTimeout(() => { waiting.delete(id); reject(new Error('Weave did not answer')); }, 180_000);
      waiting.set(id, reply => {
        clearTimeout(timer);
        waiting.delete(id);
        if (reply.ok) resolve(reply.value); else reject(new Error(String(reply.value)));
      });
      win.webContents.send('weave:agent-call', id, name, args);
    });
    if (name !== 'export_pdf') return value;
    // the folder is fixed and the name is cleaned: an agent cannot write anywhere else
    const dir = path.join(app.getPath('home'), 'Weave-Exports');
    fs.mkdirSync(dir, { recursive: true });
    const base = path.basename(String(value.name)).replace(/[^\p{L}\p{N} ._-]/gu, '_').replace(/^\.+/, '') || 'Weave.pdf';
    const target = path.join(dir, base);
    fs.writeFileSync(target, value.pdf);
    return { file: target };
  };

  const apply = async () => {
    server?.close();
    server?.closeAllConnections(); // off means off, also for agents already connected
    server = null;
    error = '';
    if (!config.enabled) return;
    try {
      server = await startAgentServer({ port: config.port, token: config.token, call });
    } catch (e) {
      error = (e as Error).message;
    }
  };
  const status = () => ({
    enabled: config.enabled,
    url: `http://127.0.0.1:${(server?.address() as { port: number } | null)?.port ?? config.port}/mcp`,
    token: config.enabled ? config.token : '',
    error,
  });

  ipcMain.handle('weave:agent-status', () => status());
  ipcMain.handle('weave:agent-enable', async (_e, enabled: boolean) => {
    config = { ...config, enabled: enabled === true };
    save(config);
    await apply();
    return status();
  });
  void apply();
}
