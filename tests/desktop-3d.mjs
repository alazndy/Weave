// Real Electron app: import a STEP file (WASM worker over app://), restart, model still there.
import { _electron as electron } from '@playwright/test';
import { copyFileSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import path from 'node:path';

const userData = mkdtempSync(path.join(tmpdir(), 'weave-3d-'));
const launch = () => electron.launch({
  executablePath: process.env.WEAVE_BIN || undefined,
  args: process.env.WEAVE_BIN ? ['--no-sandbox', `--user-data-dir=${userData}`] : ['.', '--no-sandbox', `--user-data-dir=${userData}`],
  cwd: process.cwd(),
  env: { ...process.env, NODE_ENV: 'production', HOME: userData, CFFIXED_USER_HOME: userData, SOLIDCRAFT_CLI: process.env.SOLIDCRAFT_CLI || '' },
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

  // A SolidCraft design file is converted by SolidCraft's tool and shows up as a model.
  if (process.env.SOLIDCRAFT_CLI) {
    const design = path.join(userData, 'fromsc.sc');
    execFileSync(process.env.SOLIDCRAFT_CLI, ['run', 'tests/fixtures/plate.step', '--save', design, '--quiet']);
    await page.getByTestId('step-input').setInputFiles(design);
    await page.getByRole('button', { name: 'fromsc' }).waitFor({ timeout: 120_000 });
    console.log('.sc import ok');
    await page.getByRole('button', { name: 'plate', exact: true }).click();
  }

  // Drawing page and its vector PDF: the dimension texts must be real text in the file.
  await page.getByRole('button', { name: 'Çizim oluştur' }).click();
  await page.locator('[data-view="front"]').waitFor({ timeout: 60_000 });
  await page.getByRole('button', { name: 'Kesit', exact: true }).click();
  const top = await page.locator('[data-view="top"] rect').first().boundingBox();
  await page.mouse.click(top.x + top.width / 2, top.y + top.height / 2);
  await page.locator('[data-hatch]').waitFor({ timeout: 60_000 });
  await page.getByRole('button', { name: 'Detay', exact: true }).click();
  await page.mouse.move(top.x + top.width / 4, top.y + top.height / 4);
  await page.mouse.down();
  await page.mouse.move(top.x + top.width / 4 + 25, top.y + top.height / 4, { steps: 5 });
  await page.mouse.up();
  const pdfPath = path.join(userData, 'out.pdf');
  await app.evaluate(({ session }, target) => session.defaultSession.on('will-download', (_e, item) => item.setSavePath(target)), pdfPath);
  await page.getByRole('button', { name: 'PDF' }).click();
  for (let i = 0; i < 60 && !existsSync(pdfPath); i++) await page.waitForTimeout(500);
  await page.waitForTimeout(1000);
  const { getDocument } = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const pdf = await getDocument({ data: new Uint8Array(readFileSync(pdfPath)) }).promise;
  const text = (await (await pdf.getPage(2)).getTextContent()).items.map(i => i.str);
  if (pdf.numPages !== 2 || !['60', '40', '10'].every(d => text.includes(d)) || !text.join('').includes('⌀10') || text.join('').includes('tıkla') || !text.join('').includes('A-A')) throw new Error('drawing PDF incomplete: ' + text.join('|'));
  console.log('drawing PDF ok');
  copyFileSync(pdfPath, process.env.PDF_OUT || path.join(userData, 'copy.pdf'));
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

  // An assembly from SolidCraft: parts first, the whole last. It shows as one group with a parts list.
  for (const name of ['Frame~3~Plate.step', 'Frame~4~Plate.step', 'Frame~assembly.step']) copyFileSync('tests/fixtures/plate.step', path.join(inbox, name));
  const group = page.getByRole('region', { name: 'Frame' });
  await group.getByRole('button', { name: 'Plate × 2' }).waitFor({ timeout: 60_000 });
  await group.getByRole('button', { name: 'Montaj (bütün)' }).waitFor();
  if (await page.getByRole('button', { name: 'Frame~3~Plate', exact: true }).count()) throw new Error('an assembly part was taken as a loose model');
  console.log('assembly ok');

  // The assembly sheet: assembled view, exploded view with a draggable part, balloons and parts list.
  await page.getByRole('button', { name: 'Montaj çizimi oluştur' }).click();
  await page.locator('[data-exploded-lines]').waitFor({ timeout: 60_000 });
  const before = await page.locator('[data-exploded-lines]').getAttribute('d');
  const hit = await page.locator('[data-part="Plate"]').last().boundingBox();
  await page.mouse.move(hit.x + hit.width / 2, hit.y + hit.height / 2);
  await page.mouse.down();
  await page.mouse.move(hit.x + hit.width / 2, hit.y + hit.height / 2 - 120, { steps: 8 });
  await page.mouse.up();
  await page.waitForFunction(d => document.querySelector('[data-exploded-lines]')?.getAttribute('d') !== d, before, { timeout: 60_000 });
  if (await page.locator('[data-balloon]').count() !== 1) throw new Error('equal parts must share one balloon');
  const sheetPdf = path.join(userData, 'asm.pdf');
  await app.evaluate(({ session }, target) => session.defaultSession.removeAllListeners('will-download').on('will-download', (_e, item) => item.setSavePath(target)), sheetPdf);
  await page.getByRole('button', { name: 'PDF' }).click();
  for (let i = 0; i < 60 && !existsSync(sheetPdf); i++) await page.waitForTimeout(500);
  await page.waitForTimeout(1000);
  const sheets = await (await import('pdfjs-dist/legacy/build/pdf.mjs')).getDocument({ data: new Uint8Array(readFileSync(sheetPdf)) }).promise;
  const words = (await (await sheets.getPage(sheets.numPages)).getTextContent()).items.map(i => i.str);
  // the PDF splits words into runs, so the table is checked as one string
  if (!words.join('').replace(/\s/g, '').includes('NoParçaAdet1Plate2')) throw new Error('parts list missing: ' + words.join('|'));
  await page.screenshot({ path: process.env.SHOT_OUT || path.join(userData, 'asm.png') });
  const sheetDxf = path.join(userData, 'asm.dxf');
  await app.evaluate(({ session }, target) => session.defaultSession.removeAllListeners('will-download').on('will-download', (_e, item) => item.setSavePath(target)), sheetDxf);
  await page.getByRole('button', { name: 'DXF' }).click();
  for (let i = 0; i < 60 && !existsSync(sheetDxf); i++) await page.waitForTimeout(500);
  await page.waitForTimeout(500);
  const dxf = readFileSync(sheetDxf, 'utf8');
  if (!dxf.includes('Plate') || dxf.split('\nLINE\n').length < 20) throw new Error('assembly DXF incomplete');
  console.log('assembly drawing ok');
  await app.close();
  ok = true;
} finally {
  rmSync(userData, { recursive: true, force: true });
}
console.log(ok ? 'PASS' : 'FAIL');
process.exit(ok ? 0 : 1);
