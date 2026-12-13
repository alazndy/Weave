import { readFileSync } from 'node:fs';
import { test, expect, type Page } from '@playwright/test';
import { openApp, trackErrors, autoDialogs } from './helpers';

const plate = { name: 'plate.step', mimeType: 'application/step', buffer: readFileSync('tests/fixtures/plate.step') };

const openModels = async (page: Page) => {
  await page.getByRole('button', { name: '3D modeller' }).click();
  return page.getByTestId('parts-workspace');
};
const addFile = (page: Page, file: typeof plate) => page.getByTestId('step-input').setInputFiles(file);

test.describe('3D modeller', () => {
  test('STEP ekler, ölçüyü gösterir ve yeniden açınca korur', async ({ page }) => {
    const errors = trackErrors(page);
    await openApp(page);
    const dialog = await openModels(page);
    await addFile(page, plate);
    await expect(dialog.getByText('60 × 40 × 10 mm')).toBeVisible({ timeout: 30_000 });
    await expect(dialog.locator('canvas')).toBeVisible();
    await dialog.getByRole('button', { name: 'Üst' }).click();
    await page.keyboard.press('Escape');
    await page.waitForTimeout(2000); // autosave delay
    await page.reload();
    await page.getByRole('button', { name: /Yeni Sistem Şeması/ }).click();
    await openModels(page);
    await expect(page.getByRole('button', { name: 'plate', exact: true })).toBeVisible();
    errors.expectNone();
  });

  test('bozuk dosyayı reddeder', async ({ page }) => {
    await openApp(page);
    const dialog = await openModels(page);
    await addFile(page, { ...plate, name: 'bad.step', buffer: Buffer.from('hello') });
    await expect(dialog.getByRole('alert')).toContainText('geçerli bir STEP');
    await expect(dialog.getByRole('listitem')).toHaveCount(0);
  });

  test('yeniden adlandırır ve siler', async ({ page }) => {
    autoDialogs(page);
    await openApp(page);
    const dialog = await openModels(page);
    await addFile(page, plate);
    await dialog.getByLabel('Model adı').fill('braket', { timeout: 30_000 });
    await expect(dialog.getByRole('button', { name: 'braket', exact: true })).toBeVisible();
    await dialog.getByRole('button', { name: 'Modeli sil' }).click();
    await expect(dialog.getByRole('listitem')).toHaveCount(0);
  });

  test('yeni projede model yoktur', async ({ page }) => {
    autoDialogs(page);
    await openApp(page);
    const dialog = await openModels(page);
    await addFile(page, plate);
    await expect(dialog.getByRole('listitem')).toHaveCount(1, { timeout: 30_000 });
    await page.keyboard.press('Escape');
    await page.waitForTimeout(2000);
    await page.reload();
    await page.getByRole('button', { name: 'Yeni Proje' }).click();
    await openModels(page);
    await expect(page.getByTestId('parts-workspace').getByRole('listitem')).toHaveCount(0);
  });
});

test('a STEP file dropped on the window opens the workspace and loads the model', async ({ page }) => {
  await openApp(page);
  const data = await page.evaluateHandle(async bytes => {
    const dt = new DataTransfer();
    dt.items.add(new File([new Uint8Array(bytes)], 'dropped.step', { type: 'application/step' }));
    return dt;
  }, [...readFileSync('tests/fixtures/plate.step')]);
  await page.dispatchEvent('body', 'drop', { dataTransfer: data });
  await expect(page.getByTestId('parts-workspace')).toBeVisible();
  await expect(page.getByRole('button', { name: 'dropped' })).toBeVisible({ timeout: 30_000 });
});

test('a .sc file in the browser says it needs the desktop app', async ({ page }) => {
  await openApp(page);
  await page.getByRole('button', { name: '3D modeller' }).click();
  await page.getByTestId('step-input').setInputFiles({ name: 'a.sc', mimeType: 'application/octet-stream', buffer: Buffer.from('x') });
  await expect(page.getByTestId('parts-workspace')).toContainText('masaüstü');
});

test('ports marked on a model become a library part with those ports', async ({ page }) => {
  const errors = trackErrors(page);
  await openApp(page);
  await page.getByRole('button', { name: '3D modeller' }).click();
  await page.getByTestId('step-input').setInputFiles('tests/fixtures/plate.step');
  await expect(page.getByText('60 × 40 × 10 mm')).toBeVisible({ timeout: 30_000 });
  await page.getByRole('button', { name: 'Üst', exact: true }).click(); // looking straight at the 60 x 40 face
  await page.getByRole('button', { name: 'Port ekle' }).click();
  const canvas = (await page.locator('canvas').boundingBox())!;
  await page.mouse.click(canvas.x + canvas.width / 2 - 40, canvas.y + canvas.height / 2 - 20);
  await page.mouse.click(canvas.x + canvas.width / 2 + 40, canvas.y + canvas.height / 2 + 20);
  await expect(page.getByRole('textbox', { name: 'Port adı' })).toHaveCount(2);
  await page.getByRole('textbox', { name: 'Port adı' }).first().fill('GİRİŞ');
  await page.getByRole('button', { name: /Şema parçası oluştur/ }).click();
  await expect(page.getByText('Ürün Düzenle')).toBeVisible({ timeout: 30_000 });
  await page.getByRole('button', { name: 'Kaydet', exact: true }).last().click();
  // the new part is in the library with its two ports
  await expect(page.getByText('2 P').first()).toBeVisible();
  await expect(page.getByText('plate', { exact: true }).first()).toBeVisible();
  errors.expectNone();
});
