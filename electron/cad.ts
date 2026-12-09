import { execFile } from 'node:child_process';
import { existsSync, readdirSync, statSync } from 'node:fs';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

const NATIVE = /\.(sc|f3d)$/i;
const MAX_INPUT = 200 * 1024 * 1024;
const MAX_STEP = 50 * 1024 * 1024;

export class CadError extends Error {
  constructor(public code: 'type' | 'size' | 'cli' | 'convert') {
    super(code);
  }
}

/** SolidCraft's command line tool: SOLIDCRAFT_CLI, else the newest copy under ~/Applications, else null. */
export function findCli(home: string, env: Record<string, string | undefined>): string | null {
  if (env.SOLIDCRAFT_CLI && existsSync(env.SOLIDCRAFT_CLI)) return env.SOLIDCRAFT_CLI;
  const apps = path.join(home, 'Applications');
  const installs = (existsSync(apps) ? readdirSync(apps) : []).filter(n => n.startsWith('solidcraft-'));
  const newest = installs.sort((a, b) => b.localeCompare(a, undefined, { numeric: true }));
  for (const name of newest) {
    const cli = path.join(apps, name, 'cli');
    for (const sub of existsSync(cli) ? readdirSync(cli) : []) {
      const file = path.join(cli, sub, 'solidcraft-cli');
      if (existsSync(file)) return file;
    }
  }
  return null;
}

/** Converts a SolidCraft or Fusion file to STEP with SolidCraft's tool. The tool gets fixed arguments, never a shell. */
export async function convertToStep(input: string, cli: string | null, timeoutMs = 180_000): Promise<Uint8Array> {
  if (!NATIVE.test(input)) throw new CadError('type');
  if (!cli) throw new CadError('cli');
  if (statSync(input).size > MAX_INPUT) throw new CadError('size');
  const work = await mkdtemp(path.join(tmpdir(), 'weave-cad-'));
  const out = path.join(work, 'model.step');
  try {
    await new Promise<void>((resolve, reject) => {
      execFile(cli, ['run', '--in', input, '--out', out, '--quiet'], { timeout: timeoutMs, windowsHide: true }, error =>
        error ? reject(new CadError('convert')) : resolve());
    });
    if (!existsSync(out)) throw new CadError('convert');
    if (statSync(out).size > MAX_STEP) throw new CadError('size');
    return new Uint8Array(await readFile(out));
  } finally {
    await rm(work, { recursive: true, force: true });
  }
}
