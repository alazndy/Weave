// Real app: a diagram with shapes, drawn in dark mode, comes out as a PDF and a PNG that look right (light, shapes whole).
import { _electron as electron } from '@playwright/test';
import { existsSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const dir = mkdtempSync(path.join(tmpdir(), 'weave-export-'));
const out = process.env.OUT || dir;
const app = await electron.launch({
  executablePath: process.env.WEAVE_BIN || undefined,
  args: process.env.WEAVE_BIN ? ['--no-sandbox', `--user-data-dir=${dir}`] : ['.', '--no-sandbox', `--user-data-dir=${dir}`],
  cwd: process.cwd(), env: { ...process.env, NODE_ENV: 'production', HOME: dir, CFFIXED_USER_HOME: dir },
});
try {
  const page = await app.firstWindow();
  await page.getByRole('button', { name: 'Yeni Proje' }).click();
  const toDark = page.getByRole('banner').getByRole('button', { name: 'Karanlık Mod' });
  if (await toDark.count()) await toDark.click();
  await page.getByRole('banner').getByRole('button', { name: 'Kütüphane', exact: true }).click();
  const palette = page.getByTestId('shape-palette').getByRole('button');
  const canvas = page.getByTestId('canvas-viewport');
  const box = await canvas.boundingBox();
  const drop = async (kind, fx, fy) => {
    const dt = await page.evaluateHandle(id => { const d = new DataTransfer(); d.setData('application/weave-template', id); return d; }, 'shape:' + kind);
    await canvas.dispatchEvent('drop', { dataTransfer: dt, clientX: box.x + box.width * fx, clientY: box.y + box.height * fy });
  };
  await drop('terminator', 0.3, 0.3); await drop('diamond', 0.55, 0.3); await drop('cylinder', 0.8, 0.3);
  const nodes = page.locator('[data-instance-id]');
  await nodes.nth(2).waitFor();
  await nodes.nth(0).locator('[data-port-id]').first().waitFor({ state: 'attached' });
  await nodes.nth(0).dblclick();
  await page.getByRole('textbox', { name: 'Şekil metni' }).last().fill('Başla');
  await page.getByRole('textbox', { name: 'Şekil metni' }).last().blur();
  await page.screenshot({ path: path.join(out, 'screen-dark.png') });

  const dl = async (button, file) => {
    const target = path.join(out, file);
    await app.evaluate(({ session }, t) => session.defaultSession.removeAllListeners('will-download').on('will-download', (_e, item) => item.setSavePath(t)), target);
    await button.click();
    for (let i = 0; i < 60 && !existsSync(target); i++) await page.waitForTimeout(500);
    await page.waitForTimeout(1500);
    if (!existsSync(target)) throw new Error('no ' + file);
    return target;
  };
  const pdf = await dl(page.getByTestId('ribbon').getByRole('button', { name: /PDF/ }), 'out.pdf');
  execFileSync('pdftoppm', ['-png', '-r', '60', '-f', '1', '-l', '1', pdf, path.join(out, 'pdf')]);
  await page.waitForTimeout(1500);
  await dl(page.getByTestId('ribbon').getByText('Görsel', { exact: true }), 'out.png');
  console.log('done', out);
} finally { await app.close(); }
