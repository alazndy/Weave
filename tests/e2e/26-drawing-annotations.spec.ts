import { readFileSync } from 'node:fs';
import { test, expect, type Page } from '@playwright/test';
import { openApp, trackErrors } from './helpers';

const plate = { name: 'plate.step', mimeType: 'application/step', buffer: readFileSync('tests/fixtures/plate.step') };

async function createDrawing(page: Page) {
  await openApp(page);
  await page.getByRole('button', { name: '3D modeller' }).click();
  await page.getByTestId('step-input').setInputFiles(plate);
  await page.getByRole('button', { name: 'Çizim oluştur' }).click({ timeout: 30_000 });
  await expect(page.locator('[data-view]')).toHaveCount(4, { timeout: 30_000 });
}

async function dxf(page: Page) {
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'DXF' }).click();
  return readFileSync(await (await download).path(), 'utf8');
}

test('geçme sınıfı sapmaları getirir, diş yuvaya çizilir', async ({ page }) => {
  const errors = trackErrors(page);
  await createDrawing(page);
  const diameter = page.locator('[data-dimension]').filter({ hasText: '⌀10' });
  const id = await diameter.getAttribute('data-dimension');
  const edited = page.locator(`[data-dimension="${id}"]`);
  await diameter.locator('text').click();
  const panel = page.getByRole('group', { name: 'Ölçüyü düzenle' });
  await panel.getByLabel('Geçme (H7, g6…)').fill('H7');
  await expect(edited.locator('text')).toHaveText('⌀10 H7 +0.015/0');
  await panel.getByLabel('Geçme (H7, g6…)').fill('');
  await panel.locator('label', { hasText: 'Diş' }).locator('input').fill('M12');
  await expect(edited.locator('text')).toHaveText('M12');
  // three quarters of a circle face-on, two lines in each side view that shows hidden edges
  await expect(page.locator('[data-view="top"] [data-thread]')).toHaveCount(1);
  const side = page.locator('[data-view="front"]');
  await expect(side.locator('[data-thread]')).toHaveCount(2);
  await side.locator('rect').first().click({ position: { x: 3, y: 3 }, force: true });
  await page.getByRole('button', { name: 'Gizli çizgiler' }).click();
  await expect(side.locator('[data-thread]')).toHaveCount(0);
  errors.expectNone();
});

test('yüzey sembolü eklenir, türü değişir ve DXF\'e çıkar', async ({ page }) => {
  const errors = trackErrors(page);
  await createDrawing(page);
  await page.getByRole('button', { name: 'Yüzey', exact: true }).click();
  const front = (await page.locator('[data-view="front"]').boundingBox())!;
  await page.mouse.click(front.x + front.width / 3, front.y);
  const symbol = page.locator('[data-callout]');
  await expect(symbol).toContainText('Ra 3.2');
  const panel = page.getByRole('group', { name: 'Notu düzenle' });
  await panel.getByLabel('Yazı').fill('Ra 1.6');
  const before = await symbol.locator('path').getAttribute('d');
  await panel.getByLabel('Yüzey işlemi').selectOption('raw');
  expect(await symbol.locator('path').getAttribute('d')).not.toBe(before);
  expect(await dxf(page)).toContain('Ra 1.6');
  errors.expectNone();
});

test('kesit taraması DXF\'e HATCH katmanında çıkar', async ({ page }) => {
  await createDrawing(page);
  await page.getByRole('button', { name: 'Kesit', exact: true }).click();
  const top = (await page.locator('[data-view="top"] rect').first().boundingBox())!;
  await page.mouse.click(top.x + top.width / 2 + 20, top.y + top.height / 2 + 2); // near the hole: snaps to it
  await expect(page.locator('[data-hatch]')).toHaveCount(1);
  const lines = (await dxf(page)).split('\n');
  expect(lines.filter((l, i) => l === 'HATCH' && lines[i - 1] === '8').length).toBeGreaterThan(5);
});
