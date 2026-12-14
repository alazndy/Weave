import { readFileSync } from 'node:fs';
import { test, expect, type Page } from '@playwright/test';
import { openApp, trackErrors, undoBtn } from './helpers';

const file = (name: string) => ({ name, mimeType: 'application/step', buffer: readFileSync(`tests/fixtures/${name}`) });

async function createDrawing(page: Page, name: string) {
  await openApp(page);
  await page.getByRole('button', { name: '3D modeller' }).click();
  await page.getByTestId('step-input').setInputFiles(file(name));
  await page.getByRole('button', { name: 'Çizim oluştur' }).click({ timeout: 30_000 });
  await expect(page.locator('[data-view]')).toHaveCount(4, { timeout: 30_000 });
}

test('bükümlü parçanın açınımı gelir, K değişir ve 1:1 DXF iner', async ({ page }) => {
  const errors = trackErrors(page);
  await createDrawing(page, 'bracket.step');
  await page.getByRole('button', { name: 'Açınım' }).click();
  const flat = page.locator('[data-flat]');
  await expect(flat.locator('[data-bend]')).toHaveCount(1, { timeout: 30_000 });
  await expect(flat).toContainText('90° R2');
  await expect(flat).toContainText('t=2 · K=0.44 · ');
  await expect(flat).toContainText('54.52');
  await flat.locator('rect').click({ position: { x: 2, y: 2 }, force: true });
  const panel = page.getByRole('group', { name: 'Açınım' });
  await panel.getByLabel('K katsayısı').fill('0.5');
  await expect(flat).toContainText('54.71', { timeout: 30_000 });
  const download = page.waitForEvent('download');
  await panel.getByRole('button', { name: 'Açınımı DXF indir (1:1)' }).click();
  const dxf = readFileSync(await (await download).path(), 'utf8').split('\n');
  expect(dxf.filter((l, i) => l === 'BEND' && dxf[i - 1] === '8')).toHaveLength(1);
  await page.keyboard.press('Escape');
  errors.expectNone();
});

test('açınım geri alınır', async ({ page }) => {
  await createDrawing(page, 'bracket.step');
  await page.getByRole('button', { name: 'Açınım' }).click();
  await expect(page.locator('[data-flat]')).toBeVisible({ timeout: 30_000 });
  await undoBtn(page).click();
  await expect(page.locator('[data-flat]')).toHaveCount(0);
});
