// Real Electron app: import a STEP file (WASM worker over app://), restart, model still there.
import { _electron as electron } from '@playwright/test';
import { copyFileSync, existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

const userData = mkdtempSync(path.join(tmpdir(), 'weave-3d-'));
const launch = () => electron.launch({
  executablePath: process.env.WEAVE_BIN || undefined,
  args: process.env.WEAVE_BIN ? ['--no-sandbox', `--user-data-dir=${userData}`] : ['.', '--no-sandbox', `--user-data-dir=${userData}`],
  cwd: process.cwd(),
  env: { ...process.env, NODE_ENV: 'production', HOME: userData },
});

let ok = false;
try {
  let app = await launch();
  let page = await app.firstWindow();
  await page.getByRole('button', { name: 'Yeni Proje' }).click();
  await page.getByRole('button', { name: '3D modeller' }).click();
  const started = Date.now();
  await page.getByTestId('step-input').setInputFiles('tests/fixtures/plate.step');
  await page.getByText('60 × 40 × 10 mm').waitFor({ timeout: 60_000 });
  console.log('import + view ms:', Date.now() - started);
  await page.waitForTimeout(2500);
  await app.close();

  app = await launch();
  page = await app.firstWindow();
  await page.getByRole('button', { name: /Yeni Sistem Şeması/ }).click();
  await page.getByRole('button', { name: '3D modeller' }).click();
  await page.getByRole('button', { name: 'plate', exact: true }).waitFor();
  await page.keyboard.press('Escape');

  // A file dropped in the inbox arrives by itself and is removed after the project is saved.
  const inbox = path.join(userData, 'Weave-Inbox');
  copyFileSync('tests/fixtures/plate.step', path.join(inbox, 'braket.step'));
  writeFileSync(path.join(inbox, 'bozuk.step'), 'hello');
  await page.waitForTimeout(8000);
  await page.getByRole('button', { name: '3D modeller' }).click();
  await page.getByRole('button', { name: 'braket', exact: true }).waitFor({ timeout: 30_000 });
  if (existsSync(path.join(inbox, 'braket.step'))) throw new Error('taken file still in the inbox');
  if (!existsSync(path.join(inbox, 'rejected', 'bozuk.step'))) throw new Error('bad file not set aside');
  await app.close();
  ok = true;
} finally {
  rmSync(userData, { recursive: true, force: true });
}
console.log(ok ? 'PASS' : 'FAIL');
process.exit(ok ? 0 : 1);
