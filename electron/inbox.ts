import { lstat, mkdir, readFile, readdir, rename, rm } from 'node:fs/promises';
import path from 'node:path';

const MAX_BYTES = 50 * 1024 * 1024;
const STEP = /\.(step|stp)$/i;
/** A file younger than this may still be being written. */
const SETTLE_MS = 1000;

export interface InboxFile { file: string; name: string; mtime: number }

/** The full path of a plain STEP file directly inside the inbox; throws for anything else. */
async function plainFile(dir: string, file: string) {
  if (typeof file !== 'string' || path.basename(file) !== file || !STEP.test(file)) throw new Error('Invalid inbox file');
  const full = path.join(dir, file);
  const info = await lstat(full);
  if (!info.isFile()) throw new Error('Not a regular file');
  return { full, info };
}

export async function listInbox(dir: string): Promise<InboxFile[]> {
  const names = await readdir(dir).catch(() => [] as string[]);
  const found = await Promise.all(names.map(async file => {
    try {
      const { info } = await plainFile(dir, file);
      if (Date.now() - info.mtimeMs < SETTLE_MS) return null;
      return { file, name: file.replace(STEP, ''), mtime: info.mtimeMs };
    } catch {
      return null;
    }
  }));
  return found.filter((f): f is InboxFile => f !== null);
}

export async function readInbox(dir: string, file: string): Promise<Uint8Array> {
  const { full, info } = await plainFile(dir, file);
  if (info.size > MAX_BYTES) throw new Error('File too large');
  return new Uint8Array(await readFile(full));
}

/** Removes a taken file (or sets a bad one aside), unless it was sent again since it was listed. */
export async function finishInbox(dir: string, file: string, ok: boolean, mtime: number): Promise<void> {
  const { full, info } = await plainFile(dir, file);
  if (info.mtimeMs !== mtime) return;
  if (ok) return rm(full);
  await mkdir(path.join(dir, 'rejected'), { recursive: true });
  await rename(full, path.join(dir, 'rejected', file));
}
