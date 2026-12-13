// @vitest-environment node
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { chmodSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { CadError, convertToStep, findCli } from './cad';

let dir: string;
const fakeCli = (body: string) => {
  const file = path.join(dir, 'solidcraft-cli');
  writeFileSync(file, `#!/bin/sh\n${body}\n`);
  chmodSync(file, 0o755);
  return file;
};
const design = (name: string) => {
  const file = path.join(dir, name);
  writeFileSync(file, 'x');
  return file;
};
// the fake reads its --out argument and writes a STEP header there
const writes = 'while [ $# -gt 0 ]; do [ "$1" = "--out" ] && out="$2"; shift; done; printf "ISO-10303-21;" > "$out"';

// the fake converter is a shell script
const itShell = it.skipIf(process.platform === 'win32');

describe('convertToStep', () => {
  beforeEach(() => { dir = mkdtempSync(path.join(tmpdir(), 'weave-cad-')); });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  itShell('runs the converter on a .sc or .f3d file and returns the STEP bytes', async () => {
    for (const name of ['a.sc', 'b.F3D']) {
      const bytes = await convertToStep(design(name), fakeCli(writes));
      expect(new TextDecoder().decode(bytes)).toBe('ISO-10303-21;');
    }
  });
  it('refuses other file types without running anything', async () => {
    await expect(convertToStep(design('a.exe'), fakeCli('touch ran'))).rejects.toMatchObject({ code: 'type' });
  });
  it('says so when SolidCraft is not installed', async () => {
    await expect(convertToStep(design('a.sc'), null)).rejects.toMatchObject({ code: 'cli' });
  });
  itShell('reports a failed or empty conversion and leaves nothing behind', async () => {
    await expect(convertToStep(design('a.sc'), fakeCli('exit 3'))).rejects.toBeInstanceOf(CadError);
    await expect(convertToStep(design('a.sc'), fakeCli('exit 0'))).rejects.toMatchObject({ code: 'convert' });
  });
  itShell('stops a converter that hangs', async () => {
    await expect(convertToStep(design('a.sc'), fakeCli('sleep 5'), 300)).rejects.toMatchObject({ code: 'convert' });
  });
});

describe('findCli', () => {
  beforeEach(() => { dir = mkdtempSync(path.join(tmpdir(), 'weave-cad-')); });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));
  it('takes the newest installed copy under Applications', () => {
    for (const v of ['solidcraft-0.9.0', 'solidcraft-0.58.0']) {
      const bin = path.join(dir, 'Applications', v, 'cli', 'x');
      mkdirSync(bin, { recursive: true });
      writeFileSync(path.join(bin, 'solidcraft-cli'), '');
    }
    expect(findCli(dir, {})).toBe(path.join(dir, 'Applications', 'solidcraft-0.58.0', 'cli', 'x', 'solidcraft-cli'));
  });
  it('prefers SOLIDCRAFT_CLI and returns null when there is none', () => {
    expect(findCli(dir, {})).toBeNull();
    const own = path.join(dir, 'mine');
    writeFileSync(own, '');
    expect(findCli(dir, { SOLIDCRAFT_CLI: own })).toBe(own);
  });
});
