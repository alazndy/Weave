// Starts the real app with agent access on and works on it through MCP, like an agent does.
import { _electron as electron } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

const userData = mkdtempSync(path.join(tmpdir(), 'weave-agent-'));
const token = 'test-token-'.padEnd(40, 'x');
const port = 20000 + Math.floor(Math.random() * 20000);
writeFileSync(path.join(userData, 'agent-access.json'), JSON.stringify({ enabled: true, port, token }));
const app = await electron.launch({
  executablePath: process.env.WEAVE_BIN || undefined,
  args: process.env.WEAVE_BIN ? ['--no-sandbox', `--user-data-dir=${userData}`] : ['.', '--no-sandbox', `--user-data-dir=${userData}`],
  env: { ...process.env, NODE_ENV: 'production', HOME: userData, CFFIXED_USER_HOME: userData },
});
const url = `http://127.0.0.1:${port}/mcp`;
const rpc = async (method, params) => {
  const res = await fetch(url, { method: 'POST', headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }) });
  return (await res.json()).result;
};
const tool = async (name, args = {}) => {
  const out = await rpc('tools/call', { name, arguments: args });
  if (out.isError) throw new Error(`${name}: ${out.content[0].text}`);
  return out.content[0].type === 'image' ? out.content[0] : JSON.parse(out.content[0].text);
};
const expect = (ok, what) => { if (!ok) throw new Error(what); };

let ok = false;
try {
  const page = await app.firstWindow();
  page.on('dialog', d => void d.accept()); // "close the open project?"
  await page.getByRole('button', { name: /Yeni|New/ }).first().waitFor();
  const early = await rpc('tools/call', { name: 'get_project', arguments: {} });
  expect(early.isError && /open a project/.test(early.content[0].text), 'welcome screen must be refused');
  await page.getByRole('button', { name: /Yeni Proje|Boş|New project|Blank/i }).first().click();
  await page.locator('[data-paper]').waitFor();

  await tool('add_text', { x: 200, y: 200, text: 'Ajan notu' });
  await page.getByText('Ajan notu').waitFor();
  await tool('add_zone', { x: 100, y: 100, width: 600, height: 400, label: 'Kabin' });
  let project = await tool('get_project');
  expect(project.page.texts.length === 1 && project.page.zones.length === 1, 'both items must be in the project');
  await tool('undo');
  project = await tool('get_project');
  expect(project.page.texts.length === 1 && project.page.zones.length === 0, 'undo takes one step back');

  // A project with two parts, opened the way a user opens a file, then wired by the agent.
  const port = (id, type) => ({ id, label: id, x: 0, y: 50, type, connectorType: 'USB' });
  const part = (id, name, p) => ({ id, name, imageUrl: '', width: 200, height: 100, ports: [p] });
  const file0 = path.join(userData, 'demo.weave');
  writeFileSync(file0, JSON.stringify({ version: '2.0', templates: [part('cam', 'Kamera', port('out', 'output')), part('mon', 'Monitor', port('in', 'input'))],
    pages: [{ id: 'p1', name: 'Sayfa 1', order: 1, instances: [], connections: [], zones: [], textNodes: [], comments: [] }], activePageId: 'p1' }));
  await page.getByRole('button', { name: /^(Proje|Project)$/ }).click();
  await page.locator('input[type=file][accept*=".weave"]').first().setInputFiles(file0);
  await page.waitForTimeout(1500);
  expect((await tool('list_parts')).some(t => t.templateId === 'cam'), 'the project parts are listed');
  const cam = await tool('add_part', { templateId: 'cam', x: 300, y: 300 });
  const mon = await tool('add_part', { templateId: 'mon', x: 900, y: 300 });
  await tool('connect', { from: { item: cam.id, port: 'out' }, to: { item: mon.id, port: 'in' } });
  await page.locator('[data-instance-id]').nth(1).waitFor();
  await page.locator('[data-connection-id]').first().waitFor({ state: 'attached' });
  project = await tool('get_project');
  expect(project.page.parts.length === 2 && project.page.cables.length === 1, 'two wired parts');
  console.log('tools ok');

  expect((await tool('screenshot')).data.length > 1000, 'screenshot');
  const { file } = await tool('export_pdf');
  expect(file.startsWith(path.join(userData, 'Weave-Exports')) || /Weave-Exports/.test(file), 'export folder');
  expect(existsSync(file) && readFileSync(file).subarray(0, 4).toString() === '%PDF', 'a PDF was written');
  if (file.startsWith(userData) === false) console.log('note: PDF went to', file);
  console.log('screenshot and PDF ok');

  // Real agents, each with a throwaway config folder: the user's own settings are not touched.
  const run = (cmd, args, env) => execFileSync(cmd, args, { env: { ...process.env, ...env }, encoding: 'utf8', timeout: 60_000, stdio: ['ignore', 'pipe', 'pipe'] });
  const has = cmd => { try { execFileSync('sh', ['-c', `command -v ${cmd}`]); return true; } catch { return false; } };
  if (has('claude')) {
    const env = { CLAUDE_CONFIG_DIR: mkdtempSync(path.join(tmpdir(), 'claude-cfg-')) };
    run('claude', ['mcp', 'add', '--transport', 'http', 'weave', url, '--header', `Authorization: Bearer ${token}`], env);
    console.log('claude:', run('claude', ['mcp', 'list'], env).split('\n').find(l => l.startsWith('weave'))?.replace(token, '…'));
  }
  if (has('opencode')) {
    // OpenCode reads a project config from the folder it runs in; its global one stays as it is
    const cwd = mkdtempSync(path.join(tmpdir(), 'opencode-cfg-'));
    const opencode = args => execFileSync('opencode', args, { cwd, encoding: 'utf8', timeout: 60_000 }).replace(/\x1b\[[0-9;]*m/g, '').replaceAll(token, '…');
    opencode(['mcp', 'add', 'weave-test', '--url', url, '--header', `Authorization=Bearer ${token}`]);
    let listed = '';
    for (let i = 0; i < 6 && !listed.includes('weave-test'); i++) {
      await new Promise(r => setTimeout(r, 3000));
      listed = opencode(['mcp', 'list']);
    }
    console.log('opencode:', listed.split('\n').filter(l => l.includes('weave')).join(' ') || `not listed: ${listed.trim()}`);
  }
  if (has('codex')) {
    const home = mkdtempSync(path.join(tmpdir(), 'codex-cfg-'));
    writeFileSync(path.join(home, 'config.toml'), `[mcp_servers.weave]\nurl = "${url}"\nhttp_headers = { Authorization = "Bearer ${token}" }\n`);
    console.log('codex reads the config:', run('codex', ['mcp', 'get', 'weave'], { CODEX_HOME: home }).includes(url));
  }
  // The settings screen shows the switch; turning it off cuts the agents off at once.
  await page.getByRole('button', { name: /^(Uygulama Ayarları|Ayarlar|App Settings|Settings)$/ }).click();
  const toggle = page.getByRole('checkbox', { name: /ajanları|AI agents/ });
  await toggle.scrollIntoViewIfNeeded();
  if (process.env.SHOT_OUT) await page.screenshot({ path: process.env.SHOT_OUT });
  await toggle.uncheck();
  await page.waitForTimeout(500);
  expect(await rpc('ping').then(() => false, () => true), 'no answer once access is off');
  console.log('switch off ok');
  ok = true;
} finally {
  await app.close();
}
console.log(ok ? 'PASS' : 'FAIL');
