import { readFileSync } from 'node:fs';
import { test, expect, type Page } from '@playwright/test';
import { openApp, trackErrors, undoBtn } from './helpers';

const plate = { name: 'plate.step', mimeType: 'application/step', buffer: readFileSync('tests/fixtures/plate.step') };
const dims = (page: Page) => page.locator('[data-dimension]');

async function createDrawing(page: Page) {
  await openApp(page);
  await page.getByRole('button', { name: '3D modeller' }).click();
  await page.getByTestId('step-input').setInputFiles(plate);
  await page.getByRole('button', { name: 'Çizim oluştur' }).click({ timeout: 30_000 });
  await expect(page.locator('[data-view]')).toHaveCount(4, { timeout: 30_000 });
}

/** Snap points of the top view, left to right. */
async function snaps(page: Page) {
  const all = await page.locator('[data-snap="top"]').all();
  const boxes = await Promise.all(all.map(async s => ({ s, box: (await s.boundingBox())! })));
  return boxes.sort((a, b) => a.box.x - b.box.x || a.box.y - b.box.y);
}

for (const [type, expected] of [['chain', ['30', '30']], ['baseline', ['30', '60']], ['ordinate', ['0', '30', '60']]] as const) {
  test(`${type} ölçü: ilk ikiden sonra her nokta bir ölçü ekler`, async ({ page }) => {
    const errors = trackErrors(page);
    await createDrawing(page);
    const before = await dims(page).count();
    await page.getByLabel('Ölçü türü').selectOption(type);
    const points = await snaps(page);
    const [left, mid, right] = [points[0], points.find(p => Math.abs(p.box.x - (points[0].box.x + points.at(-1)!.box.x) / 2) < 3)!, points.at(-1)!];
    await left.s.click({ force: true });
    await mid.s.click({ force: true });
    await page.mouse.click(left.box.x + 20, left.box.y + 60);
    await right.s.click({ force: true });
    await expect(dims(page)).toHaveCount(before + expected.length);
    expect((await dims(page).locator('text').allTextContents()).slice(before)).toEqual(expected);
    await undoBtn(page).click();
    await expect(dims(page)).toHaveCount(before + expected.length - 1);
    errors.expectNone();
  });
}
