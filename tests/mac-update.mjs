// Builds an old and a new version, starts the old one and lets it update itself, the way a user's Mac does.
// CI only: the updater writes to the real ~/Library.
import { _electron as electron } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { createReadStream, existsSync, mkdtempSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import { tmpdir } from 'node:os';
import path from 'node:path';

if (!process.env.CI || process.platform !== 'darwin') throw new Error('runs on a macOS CI runner only');
const work = mkdtempSync(path.join(tmpdir(), 'weave-update-'));
const port = 8765;
const { build } = JSON.parse(readFileSync('package.json', 'utf8'));
const config = path.join(work, 'builder.json');
writeFileSync(config, JSON.stringify({ ...build, afterPack: path.resolve(build.afterPack), publish: [{ provider: 'generic', url: `http://127.0.0.1:${port}` }] }));
for (const version of ['0.0.1', '0.0.2']) {
  execFileSync('pnpm', ['exec', 'electron-builder', '--mac', 'zip', `--${process.arch}`, '--publish', 'never', '-c', config,
    `-c.extraMetadata.version=${version}`, `-c.directories.output=${path.join(work, version)}`], { stdio: 'inherit' });
}

const installed = path.join(work, 'installed', 'Weave.app');
execFileSync('ditto', [path.join(work, '0.0.1', process.arch === 'x64' ? 'mac' : `mac-${process.arch}`, 'Weave.app'), installed]);
const version = () => execFileSync('plutil', ['-extract', 'CFBundleShortVersionString', 'raw', path.join(installed, 'Contents', 'Info.plist')], { encoding: 'utf8' }).trim();

const feed = path.join(work, '0.0.2');
const server = http.createServer((req, res) => {
  const file = path.join(feed, path.basename(decodeURIComponent(new URL(req.url, 'http://x').pathname)));
  if (!existsSync(file)) return res.writeHead(404).end();
  console.log('served', path.basename(file), req.headers.range ?? '');
  res.writeHead(200, { 'content-length': statSync(file).size });
  createReadStream(file).pipe(res);
}).listen(port, '127.0.0.1');

let ok = false;
try {
  const app = await electron.launch({ executablePath: path.join(installed, 'Contents', 'MacOS', 'Weave'), args: [`--user-data-dir=${path.join(work, 'data')}`] });
  app.process().stdout.on('data', d => process.stdout.write(`[app] ${d}`));
  app.process().stderr.on('data', d => process.stdout.write(`[app] ${d}`));
  const page = await app.firstWindow();
  const status = () => page.evaluate(() => window.electron.updater.getStatus());
  const until = async state => {
    for (let i = 0; i < 180; i++) {
      const s = await status();
      if (s.state === state) return;
      if (s.state === 'error') throw new Error(`update failed: ${s.message}`);
      await page.waitForTimeout(1000);
    }
    throw new Error(`never reached "${state}": ${JSON.stringify(await status())}`);
  };
  await page.evaluate(() => window.electron.updater.check());
  await until('available');
  await page.evaluate(() => window.electron.updater.download());
  await until('ready');
  await page.waitForTimeout(10_000); // Squirrel takes its own copy of the download
  await page.evaluate(() => window.electron.updater.install()).catch(() => {});
  for (let i = 0; i < 180 && version() !== '0.0.2'; i++) await new Promise(r => setTimeout(r, 1000));
  if (version() !== '0.0.2') {
    const log = path.join(process.env.HOME, 'Library/Caches/com.weave.app.ShipIt/ShipIt_stderr.log');
    if (existsSync(log)) console.log(readFileSync(log, 'utf8').slice(-3000));
    throw new Error(`still ${version()} after install`);
  }
  console.log('updated 0.0.1 -> 0.0.2');
  ok = true;
} finally {
  server.close();
  try { execFileSync('pkill', ['-f', installed]); } catch { /* not running */ }
}
console.log(ok ? 'PASS' : 'FAIL');
process.exit(ok ? 0 : 1);
