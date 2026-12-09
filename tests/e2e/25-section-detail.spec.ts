import { copyFileSync, readFileSync } from 'node:fs';
import { test, expect, type Page } from '@playwright/test';
import { openApp, trackErrors, undoBtn } from './helpers';

const plate = { name: 'plate.step', mimeType: 'application/step', buffer: readFileSync('tests/fixtures/plate.step') };
const section = (page: Page) => page.locator('[data-view="A"]');

async function createDrawing(page: Page) {
  await openApp(page);
  await page.getByRole('button', { name: '3D modeller' }).click();
  await page.getByTestId('step-input').setInputFiles(plate);
  await page.getByRole('button', { name: 'Çizim oluştur' }).click({ timeout: 30_000 });
  await expect(page.locator('[data-view]')).toHaveCount(4, { timeout: 30_000 });
}
const centre = async (page: Page, view: string) => {
  const b = (await page.locator(`[data-view="${view}"] rect`).first().boundingBox())!;
  return { x: b.x + b.width / 2, y: b.y + b.height / 2, b };
};
async function addSection(page: Page) {
  await page.getByRole('button', { name: 'Kesit', exact: true }).click();
  const top = await centre(page, 'top');
  await page.mouse.click(top.x + 20, top.y + 2); // near the hole centre: snaps to it
  await expect(section(page)).toBeVisible({ timeout: 30_000 });
}

test.describe('Kesit ve detay', () => {
  test('delikten geçen kesit taralı gelir, harflenir ve geri alınır', async ({ page }) => {
    const errors = trackErrors(page);
    await createDrawing(page);
    await addSection(page);
    await expect(section(page)).toContainText('A-A');
    await expect(section(page).locator('[data-hatch]')).toHaveCount(1);
    await expect(page.locator('[data-cut="A"]')).toHaveCount(1);
    // through the hole centre: two separate faces
    const d = await section(page).locator('[data-hatch]').getAttribute('d');
    expect(d!.match(/M/g)).toHaveLength(2);
    await undoBtn(page).click();
    await expect(section(page)).toHaveCount(0);
    errors.expectNone();
  });

  test('kesitte gerçek ölçü alınır; kesit silinince ölçüsü de gider', async ({ page }) => {
    await createDrawing(page);
    await addSection(page);
    await page.getByRole('button', { name: 'Ölçü', exact: true }).click();
    const snaps = page.locator('[data-snap="A"]');
    await expect(snaps.first()).toBeVisible();
    const boxes = await Promise.all((await snaps.all()).map(async s => ({ s, x: (await s.boundingBox())!.x })));
    boxes.sort((a, b) => a.x - b.x);
    await boxes[0].s.click({ force: true });
    await boxes[boxes.length - 1].s.click({ force: true });
    const cut = await centre(page, 'A');
    await page.mouse.click(cut.x, cut.b.y + cut.b.height + 30);
    await page.keyboard.press('Escape');
    await expect(page.locator('[data-dimension]')).toHaveCount(5);
    await expect(page.locator('[data-dimension]').filter({ hasText: '60' })).toHaveCount(2);
    const view = await centre(page, 'A');
    await page.mouse.click(view.b.x + 8, view.b.y + 2);
    await page.keyboard.press('Delete');
    await expect(section(page)).toHaveCount(0);
    await expect(page.locator('[data-cut]')).toHaveCount(0);
    await expect(page.locator('[data-dimension]')).toHaveCount(4);
  });

  test('detay dairesi büyütülmüş görünüş açar ve kaydedilir', async ({ page }) => {
    await createDrawing(page);
    await page.getByRole('button', { name: 'Detay', exact: true }).click();
    const top = await centre(page, 'top');
    await page.mouse.move(top.x, top.y);
    await page.mouse.down();
    await page.mouse.move(top.x + 30, top.y, { steps: 4 });
    await page.mouse.up();
    const detail = page.locator('[data-view="A"]');
    await expect(detail).toContainText(/A \([0-9]+:[0-9]+\)/);
    await expect((await detail.locator('rect').first().boundingBox())!.width).toBeGreaterThan(80);
    await page.waitForTimeout(2000);
    await page.reload();
    await page.getByRole('button', { name: /Yeni Sistem Şeması/ }).click();
    await page.getByText(/Çizim: plate/).first().click();
    await expect(detail).toHaveCount(1, { timeout: 30_000 });
  });

  test('kesit çizgisinin üstünden başlayan detay dairesi de açılır', async ({ page }) => {
    await createDrawing(page);
    await addSection(page);
    await page.getByRole('button', { name: 'Detay', exact: true }).click();
    const top = await centre(page, 'top'); // the cutting line runs through the centre
    await page.mouse.move(top.x + 25, top.y);
    await page.mouse.down();
    await page.mouse.move(top.x + 45, top.y, { steps: 4 });
    await page.mouse.up();
    await expect(page.locator('[data-view="B"]')).toBeVisible();
  });

  test('dikey sürükleme dikey kesit çizgisi verir', async ({ page }) => {
    await createDrawing(page);
    await page.getByRole('button', { name: 'Kesit', exact: true }).click();
    const top = await centre(page, 'top');
    await page.mouse.move(top.x, top.y - 30);
    await page.mouse.down();
    await page.mouse.move(top.x + 2, top.y + 30, { steps: 4 });
    await page.mouse.up();
    await expect(section(page)).toBeVisible({ timeout: 30_000 });
    const line = (await page.locator('[data-cut="A"] path').first().boundingBox())!;
    expect(line.height).toBeGreaterThan(line.width);
  });

  test('tek ölçü aracı: kenar, daire ve D tuşu; araç Esc’e kadar açık kalır', async ({ page }) => {
    const errors = trackErrors(page);
    await createDrawing(page);
    await page.keyboard.press('d');
    await expect(page.getByRole('button', { name: 'Ölçü', exact: true })).toHaveAttribute('aria-pressed', 'true');
    const edges = page.locator('[data-edge="top"]');
    const widest = await Promise.all((await edges.all()).map(async e => ({ e, b: (await e.boundingBox())! })));
    const bottom = widest.filter(w => w.b.width > w.b.height).sort((a, b) => b.b.y - a.b.y)[0];
    await page.mouse.click(bottom.b.x + bottom.b.width / 4, bottom.b.y + bottom.b.height / 2);
    await page.mouse.click(bottom.b.x + bottom.b.width / 4, bottom.b.y + 40);
    await expect(page.locator('[data-dimension]')).toHaveCount(5);
    await expect(page.locator('[data-dimension]').filter({ hasText: '60' })).toHaveCount(2);
    const hole = (await page.locator('[data-circle="top"]').boundingBox())!;
    await page.mouse.click(hole.x + 1, hole.y + hole.height / 2);
    await page.mouse.click(hole.x - 30, hole.y - 30);
    await expect(page.locator('[data-dimension]').filter({ hasText: '⌀10' })).toHaveCount(2);
    await page.keyboard.press('Escape');
    await expect(page.locator('[data-snap]')).toHaveCount(0);
    errors.expectNone();
  });

  test('paralel iki kenar arası ve açı ikinci kenara tıklayarak alınır', async ({ page }) => {
    await createDrawing(page);
    await page.keyboard.press('d');
    const boxes = await Promise.all((await page.locator('[data-edge="top"]').all()).map(async e => (await e.boundingBox())!));
    const flat = boxes.filter(b => b.width > b.height).sort((a, b) => a.y - b.y);
    const upright = boxes.filter(b => b.height > b.width).sort((a, b) => a.x - b.x);
    const upper = flat[0], lower = flat[flat.length - 1], left = upright[0];
    const on = (b: typeof upper) => [b.x + b.width / 4, b.y + b.height / 4] as const;
    await page.mouse.click(...on(upper));
    await page.mouse.click(...on(lower));
    await page.mouse.click(upper.x + upper.width + 30, upper.y + 20);
    await expect(page.locator('[data-dimension]').filter({ hasText: '40' })).toHaveCount(2);
    await page.mouse.click(...on(upper));
    await page.mouse.click(...on(left));
    await page.mouse.click(upper.x + 30, upper.y + 30);
    await expect(page.locator('[data-dimension]').filter({ hasText: '90°' })).toHaveCount(1);
  });
});

test.describe('Ölçü yazısı ve tolerans', () => {
  test('seçili ölçüye tolerans, diş ve derinlik yazılır; geri alınır', async ({ page }) => {
    await createDrawing(page);
    const dims = page.locator('[data-dimension]');
    await dims.filter({ hasText: '60' }).locator('text').click();
    const edit = page.getByRole('group', { name: 'Ölçüyü düzenle' });
    await edit.getByLabel('Üst tol.').fill('0.1');
    await edit.getByLabel('Alt tol.').fill('-0.05');
    await expect(dims.filter({ hasText: '60 +0.1/-0.05' })).toHaveCount(1);
    await dims.filter({ hasText: '⌀10' }).locator('text').click();
    await edit.getByLabel('Diş').fill('M10×1.5');
    await edit.getByLabel('Derinlik').fill('8');
    await expect(dims.filter({ hasText: 'M10×1.5 ↧8' })).toHaveCount(1);
    await undoBtn(page).click();
    await expect(dims.filter({ hasText: 'M10×1.5 ↧8' })).toHaveCount(0);
  });
});

test('DXF: gerçek boyutta çizgiler ve ölçü yazıları iner', async ({ page }) => {
  await createDrawing(page);
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'DXF' }).click();
  const file = await (await download).path();
  if (process.env.DXF_OUT) copyFileSync(file!, process.env.DXF_OUT);
  const dxf = readFileSync(file!, 'utf8');
  expect(dxf).toContain('AC1009');
  expect(dxf.match(/\nLINE\n/g)!.length).toBeGreaterThan(20);
  expect(dxf).toContain('%%c10');
  // the plate is 60 wide: some line runs from x=a to x=a+60 at true size
  const xs = [...dxf.matchAll(/\n10\n(-?[\d.]+)\n20\n(-?[\d.]+)\n30\n0\n11\n(-?[\d.]+)\n21\n(-?[\d.]+)/g)].map(m => [Number(m[1]), Number(m[2]), Number(m[3]), Number(m[4])]);
  expect(xs.some(([x1, y1, x2, y2]) => Math.abs(Math.abs(x2 - x1) - 60) < 0.05 && Math.abs(y1 - y2) < 1e-3)).toBe(true);
});

test.describe('Not, malzeme ve başlık bloğu', () => {
  test('okla not eklenir, yazısı değişir, sürüklenir, silinir ve kaydedilir', async ({ page }) => {
    await createDrawing(page);
    await page.keyboard.press('n');
    const top = await centre(page, 'top');
    await page.mouse.click(top.x + 5, top.y);          // arrow tip on the part
    await page.mouse.click(top.x + 120, top.y + 60);   // text position
    const note = page.locator('[data-callout]');
    await expect(note).toHaveCount(1);
    await page.getByLabel('Yazı').fill('1×45° pah');
    await expect(note).toContainText('1×45° pah');
    const textBefore = (await note.locator('text').boundingBox())!;
    const grab = { x: textBefore.x + textBefore.width / 2, y: textBefore.y + textBefore.height / 2 };
    await page.mouse.move(grab.x, grab.y);
    await page.mouse.down();
    await page.mouse.move(grab.x + 40, grab.y, { steps: 4 });
    await page.mouse.up();
    expect((await note.locator('text').boundingBox())!.x).toBeGreaterThan(textBefore.x + 10); // the arrow tip stays
    await page.waitForTimeout(2000);
    await page.reload();
    await page.getByRole('button', { name: /Yeni Sistem Şeması/ }).click();
    await page.getByText(/Çizim: plate/).first().click();
    await expect(note).toContainText('1×45° pah', { timeout: 30_000 });
    await note.locator('text').click();
    await page.keyboard.press('Delete');
    await expect(note).toHaveCount(0);
  });

  test('malzeme seçilince kütle yazılır, başlık bloğu çizim adını alır', async ({ page }) => {
    await createDrawing(page);
    await page.getByLabel('Malzeme').selectOption('steel');
    // 60 x 40 x 10 plate minus a 10 mm hole, 7.85 g/cm³
    await expect(page.locator('[data-paper]')).toContainText('Kütle: 0.1');
    await expect(page.getByTestId('title-block')).toContainText('plate');
  });
});

test('yarım kesit: yalnızca yarısı taranır, diğer yarı dış görünüş kalır', async ({ page }) => {
  await createDrawing(page);
  await page.getByRole('button', { name: 'Kesit', exact: true }).click();
  await page.getByRole('button', { name: 'Yarım kesit' }).click();
  const top = await centre(page, 'top');
  await page.mouse.click(top.x + 20, top.y + 2);
  await expect(section(page)).toBeVisible({ timeout: 30_000 });
  const d = await section(page).locator('[data-hatch]').getAttribute('d');
  expect(d!.match(/M/g)).toHaveLength(1);
});
