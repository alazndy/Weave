import { readFileSync } from 'node:fs';
import { test, expect, type Page } from '@playwright/test';
import { openApp, trackErrors, autoDialogs, undoBtn, dropTemplate, nodes, CAMERA } from './helpers';

const plate = { name: 'plate.step', mimeType: 'application/step', buffer: readFileSync('tests/fixtures/plate.step') };
const views = (page: Page) => page.locator('[data-view]');
const dims = (page: Page) => page.locator('[data-dimension]');
const texts = (page: Page) => dims(page).locator('text').allTextContents();

async function createDrawing(page: Page) {
  await openApp(page);
  await page.getByRole('button', { name: '3D modeller' }).click();
  await page.getByTestId('step-input').setInputFiles(plate);
  await page.getByRole('button', { name: 'Çizim oluştur' }).click({ timeout: 30_000 });
  await expect(views(page)).toHaveCount(4, { timeout: 30_000 });
}

test.describe('Teknik çizim', () => {
  test('dört görünüş ve otomatik ölçüler gelir, antet ölçeği gösterir', async ({ page }) => {
    const errors = trackErrors(page);
    await createDrawing(page);
    expect((await texts(page)).sort()).toEqual(['10', '40', '60', '⌀10']);
    await expect(page.locator('#legend-export-area')).toContainText(/[0-9]+:[0-9]+/);
    errors.expectNone();
  });

  test('görünüş sürüklenir ve geri alınır', async ({ page }) => {
    await createDrawing(page);
    const front = page.locator('[data-view="front"]');
    const before = (await front.boundingBox())!;
    await page.mouse.move(before.x + before.width / 2, before.y + before.height / 2);
    await page.mouse.down();
    await page.mouse.move(before.x + before.width / 2 + 40, before.y + before.height / 2 + 10, { steps: 5 });
    await page.mouse.up();
    expect((await front.boundingBox())!.x).toBeGreaterThan(before.x + 20);
    await undoBtn(page).click();
    await expect.poll(async () => Math.round((await front.boundingBox())!.x)).toBe(Math.round(before.x));
  });

  test('ölçü silinir, iki noktayla yenisi eklenir ve kaydedilir', async ({ page }) => {
    await createDrawing(page);
    await dims(page).filter({ hasText: '60' }).locator('text').click();
    await page.keyboard.press('Delete');
    await expect(dims(page)).toHaveCount(3);
    await page.getByRole('button', { name: 'Ölçü', exact: true }).click();
    const snaps = page.locator('[data-snap="top"]');
    const boxes = await Promise.all((await snaps.all()).map(async s => ({ s, box: (await s.boundingBox())! })));
    boxes.sort((a, b) => a.box.x - b.box.x);
    await boxes[0].s.click({ force: true });
    await boxes[boxes.length - 1].s.click({ force: true });
    const view = (await page.locator('[data-view="top"] rect').first().boundingBox())!;
    await page.mouse.click(view.x + view.width / 2, view.y + view.height + 30);
    await expect(dims(page)).toHaveCount(4);
    expect(await texts(page)).toContain('60');
    await page.waitForTimeout(2000);
    await page.reload();
    await page.getByRole('button', { name: /Yeni Sistem Şeması/ }).click();
    await page.getByText(/Çizim: plate/).first().click();
    await expect(dims(page)).toHaveCount(4, { timeout: 30_000 });
  });

  test('şema sayfasında parça listesi durur, çizim sayfasında yoktur', async ({ page }) => {
    await createDrawing(page);
    await expect(page.getByTestId('drawing-tools')).toBeVisible();
    await page.getByText('Sayfa 1', { exact: true }).first().click();
    await expect(views(page)).toHaveCount(0);
    await expect(page.getByTestId('drawing-tools')).toHaveCount(0);
  });

  test('modeli silinen çizim bunu söyler', async ({ page }) => {
    autoDialogs(page);
    await createDrawing(page);
    await page.getByRole('button', { name: '3D modeller' }).click();
    await page.getByRole('button', { name: 'Modeli sil' }).click();
    await page.keyboard.press('Escape');
    await expect(page.getByText('Model bulunamadı')).toBeVisible();
  });
});

test.describe('Teknik çizim güvenliği', () => {
  const saveProject = async (page: Page) => {
    await page.getByRole('tab', { name: 'Proje' }).click();
    const download = page.waitForEvent('download');
    await page.getByRole('tabpanel').getByRole('button', { name: 'Kaydet', exact: true }).click();
    return JSON.parse(Buffer.concat(await (await (await download).createReadStream()).toArray()).toString('utf8'));
  };
  const openProject = (page: Page, project: unknown) =>
    page.locator('input[type="file"][accept*=".weave"]').first()
      .setInputFiles({ name: 'x.weave', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(project)) });

  test('bağlandığı nokta kaybolan ölçü "kopuk" olur ve PDF önce sorar', async ({ page }) => {
    const seen = autoDialogs(page);
    await createDrawing(page);
    const project = await saveProject(page);
    const drawing = project.pages[1].drawing;
    drawing.dimensions.find((d: { kind: string }) => d.kind === 'diameter').a = [7, 7, 10];
    await openProject(page, project);
    await expect(dims(page).filter({ hasText: 'kopuk' })).toHaveCount(1, { timeout: 30_000 });
    await page.getByRole('button', { name: 'PDF' }).click();
    await expect.poll(() => seen.some(d => d.message.includes('kopuk ölçü'))).toBe(true);
  });

  test('bozuk çizim alanı olan dosya çökmeden açılır', async ({ page }) => {
    const errors = trackErrors(page);
    autoDialogs(page);
    await createDrawing(page);
    const project = await saveProject(page);
    project.pages[1].drawing = { modelId: 5 };
    await openProject(page, project);
    await expect(views(page)).toHaveCount(0);
    errors.expectNone();
  });
});

test('çizim sayfasının notu şema notlarının üzerine yazmaz', async ({ page }) => {
  await createDrawing(page);
  const block = page.locator('#legend-export-area');
  const wiringNote = 'Tüm bağlantılar';
  await expect(block).not.toContainText(wiringNote);
  await block.getByText('Not eklemek için tıkla').click();
  await page.keyboard.type('Keskin kenarları kır');
  await page.keyboard.press('Control+Enter');
  await expect(block).toContainText('Keskin kenarları kır');
  await page.getByText('Sayfa 1', { exact: true }).first().click();
  await expect(block).toContainText(wiringNote);
  await expect(block).not.toContainText('Keskin kenarları kır');
});

test('kağıt dikeye dönünce görünüşler kağıtta kalır', async ({ page }) => {
  await createDrawing(page);
  await page.getByRole('tab', { name: 'Proje' }).click();
  await page.getByRole('button', { name: 'Dikey', exact: true }).click();
  await expect.poll(async () => {
    const sheet = (await page.locator('[data-paper]').boundingBox())!;
    const boxes = await Promise.all((await views(page).all()).map(async v => (await v.boundingBox())!));
    return sheet.height > sheet.width && boxes.every(b => b.x >= sheet.x && b.x + b.width <= sheet.x + sheet.width);
  }).toBe(true);
});

test('çizim sayfasına klavyeyle parça yapıştırılamaz', async ({ page }) => {
  await openApp(page);
  await dropTemplate(page, CAMERA.id, 500, 300);
  await nodes(page).first().click();
  await page.keyboard.press('Control+c');
  await page.getByRole('button', { name: '3D modeller' }).click();
  await page.getByTestId('step-input').setInputFiles(plate);
  await page.getByRole('button', { name: 'Çizim oluştur' }).click({ timeout: 30_000 });
  await expect(views(page)).toHaveCount(4, { timeout: 30_000 });
  await expect(page.locator('[data-paper]')).toContainText('1. açı');
  await page.keyboard.press('Control+v');
  await page.waitForTimeout(500);
  await expect(nodes(page)).toHaveCount(0);
});
