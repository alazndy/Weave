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

test('datum ve GD&T çerçevesi eklenir, düzenlenir ve DXF\'e çıkar', async ({ page }) => {
  const errors = trackErrors(page);
  await createDrawing(page);
  const view = (await page.locator('[data-view="front"] rect').first().boundingBox())!;
  const place = async (tool: string, x: number) => {
    await page.getByRole('button', { name: tool, exact: true }).click();
    await page.mouse.click(x, view.y);
    await page.mouse.click(x, view.y - 40);
  };
  await place('Datum', view.x + view.width / 4);
  await expect(page.locator('[data-callout] text')).toHaveText(['A']);
  await place('GD&T', view.x + view.width * 0.6);
  const frame = page.locator('[data-callout]').last();
  await expect(frame.locator('text')).toHaveText(['0.1']);
  const panel = page.getByRole('group', { name: 'Notu düzenle' });
  const before = await frame.locator('path').first().getAttribute('d');
  await panel.getByLabel('Sembol').selectOption('perpendicularity');
  await panel.getByLabel('Yazı').fill('0.05');
  await panel.getByLabel('Datumlar').fill('A');
  await expect(frame.locator('text')).toHaveText(['0.05', 'A']);
  expect(await frame.locator('path').first().getAttribute('d')).not.toBe(before);
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'DXF' }).click();
  expect(readFileSync(await (await download).path(), 'utf8')).toContain('0.05');
  errors.expectNone();
});

test('kademeli kesit: noktalara tıkla, Enter; çizgi basamak yapar ve geri alınır', async ({ page }) => {
  const errors = trackErrors(page);
  await createDrawing(page);
  await page.getByRole('button', { name: 'Kesit', exact: true }).click();
  await page.getByRole('button', { name: 'Kademeli kesit' }).click();
  const points = await snaps(page);
  const centre = (points[0].box.x + points.at(-1)!.box.x) / 2;
  await points.find(p => Math.abs(p.box.x - centre) < 3)!.s.click({ force: true });
  await points.at(-1)!.s.click({ force: true });
  await page.keyboard.press('Enter');
  await expect(page.locator('[data-view="A"] [data-hatch]')).toHaveCount(1, { timeout: 30_000 });
  await expect(page.locator('[data-view="A"]')).toContainText('A-A');
  const line = await page.locator('[data-cut="A"] path').nth(1).getAttribute('d');
  expect(line!.match(/L/g)!.length).toBe(3); // one step: two more corners than a straight line
  await undoBtn(page).click();
  await expect(page.locator('[data-cut="A"]')).toHaveCount(0);
  errors.expectNone();
});
