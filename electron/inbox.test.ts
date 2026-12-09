// @vitest-environment node
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { existsSync, mkdirSync, mkdtempSync, rmSync, statSync, symlinkSync, truncateSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { finishInbox, listInbox, readInbox } from './inbox';

let dir: string;
const put = (name: string, text = 'ISO-10303-21;') => {
  const file = path.join(dir, name);
  writeFileSync(file, text);
  utimesSync(file, new Date(Date.now() - 5000), new Date(Date.now() - 5000));
  return file;
};

describe('inbox', () => {
  beforeEach(() => { dir = mkdtempSync(path.join(tmpdir(), 'weave-inbox-')); });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  it('lists only plain STEP files that are done being written', async () => {
    put('braket.step');
    put('notes.txt');
    mkdirSync(path.join(dir, 'sub.step'));
    symlinkSync(put('real.stp'), path.join(dir, 'link.step'));
    writeFileSync(path.join(dir, 'fresh.step'), 'x');
    expect((await listInbox(dir)).map(f => f.name).sort()).toEqual(['braket', 'real']);
  });

  it('refuses paths outside the inbox and links', async () => {
    symlinkSync('/etc/hostname', path.join(dir, 'link.step'));
    await expect(readInbox(dir, '../x.step')).rejects.toThrow();
    await expect(readInbox(dir, 'link.step')).rejects.toThrow();
  });

  it('refuses a file over 50 MB without reading it', async () => {
    truncateSync(put('big.step'), 50 * 1024 * 1024 + 1);
    await expect(readInbox(dir, 'big.step')).rejects.toThrow();
  });

  it('deletes a taken file and moves a rejected one aside', async () => {
    const ok = put('a.step'), bad = put('b.step');
    await finishInbox(dir, 'a.step', true, statSync(ok).mtimeMs);
    await finishInbox(dir, 'b.step', false, statSync(bad).mtimeMs);
    expect(existsSync(ok)).toBe(false);
    expect(existsSync(bad)).toBe(false);
    expect(existsSync(path.join(dir, 'rejected', 'b.step'))).toBe(true);
  });

  it('keeps a file that was sent again in the meantime', async () => {
    const file = put('a.step');
    await finishInbox(dir, 'a.step', true, statSync(file).mtimeMs - 1000);
    expect(existsSync(file)).toBe(true);
  });

  it('lists an assembly only once its last file, the whole assembly, has arrived', async () => {
    put('Frame~3~Plate.step');
    put('Frame~7~Bolt M6.step');
    expect(await listInbox(dir)).toEqual([]);
    put('Frame~assembly.step');
    const files = await listInbox(dir);
    expect(files.map(f => f.assembly)).toEqual(expect.arrayContaining([
      { name: 'Frame', part: 'Plate', id: 3 },
      { name: 'Frame', part: 'Bolt M6', id: 7 },
      { name: 'Frame', part: null },
    ]));
    expect(files).toHaveLength(3);
  });

  it('keeps one assembly from taking in the parts of another', async () => {
    put('A~1~x.step');
    put('B~assembly.step');
    expect((await listInbox(dir)).map(f => f.file)).toEqual(['B~assembly.step']);
  });
});
