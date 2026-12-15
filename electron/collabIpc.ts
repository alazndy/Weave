import { app, ipcMain, type BrowserWindow } from 'electron';
import { randomBytes } from 'node:crypto';
import { connect, localTarget, startCollabServer, type Connection, type CollabServer, type Message } from './collab';

/** The window's side of live work: host a session or join one, and pass messages both ways. */
export function setupCollab(window: () => BrowserWindow | null) {
  let server: CollabServer | null = null;
  let conn: Connection | null = null;

  const tell = (message: Message) => window()?.webContents.send('weave:collab-event', message);
  const end = () => { conn?.close(); server?.stop(); conn = null; server = null; };
  const mine = (e: Electron.IpcMainInvokeEvent) => e.sender === window()?.webContents;
  const options = (name: string) => ({
    name: String(name ?? '').slice(0, 40),
    onMessage: tell,
    onEnd: () => { if (conn) { conn = null; server?.stop(); server = null; tell({ t: 'ended' }); } },
  });

  ipcMain.handle('weave:collab-host', async (e, name: string) => {
    if (!mine(e) || conn) return { error: 'busy' };
    const hostKey = randomBytes(16).toString('hex');
    try {
      server = await startCollabServer({ hostKey });
      conn = await connect({ host: '127.0.0.1', port: server.port, hostKey, ...options(name) });
      return { id: conn.id, port: server.port, code: server.code, addresses: server.addresses };
    } catch (error) {
      end();
      return { error: (error as Error).message };
    }
  });

  ipcMain.handle('weave:collab-join', async (e, address: string, code: string, name: string) => {
    if (!mine(e) || conn) return { error: 'busy' };
    const target = localTarget(String(address));
    if (!target) return { error: 'address' };
    try {
      conn = await connect({ ...target, code: String(code), ...options(name) });
      return { id: conn.id };
    } catch (error) {
      conn = null;
      return { error: (error as Error).message };
    }
  });

  ipcMain.handle('weave:collab-send', async (e, message: Message) => {
    if (!mine(e) || !conn) return false;
    try { await conn.send(message); return true; } catch { return false; }
  });
  ipcMain.handle('weave:collab-leave', e => { if (mine(e)) end(); });
  app.on('before-quit', end);
}
