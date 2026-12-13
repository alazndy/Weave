import { test, expect, type Page } from '@playwright/test';
import { openApp, fitPage, placePair, undoBtn, flushAutosave, trackErrors } from './helpers';

const title = (page: Page) => page.getByTestId('title-block');
const bom = (page: Page) => page.getByTestId('bom-table');
const paper = (page: Page) => page.locator('[data-paper]');
const box = async (page: Page, what: ReturnType<typeof title>) => (await what.boundingBox())!;
const drag = async (page: Page, handle: string, dx: number, dy: number) => {
  const h = (await page.getByTestId(handle).boundingBox())!;
  await page.mouse.move(h.x + h.width / 2, h.y + h.height / 2);
  await page.mouse.down();
  await page.mouse.move(h.x + h.width / 2 + dx, h.y + h.height / 2 + dy, { steps: 6 });
  await page.mouse.up();
};
const panel = async (page: Page, name: 'Antet paneli' | 'Yerleşim paneli') => {
  await page.getByRole('button', { name }).click();
  return page.getByTestId('sheet-panel');
};

test.describe('Antet ve sayfa yerleşimi', () => {
  test('antet sürüklenir, yeniden açınca yerinde durur, köşeye oturur', async ({ page }) => {
    const errors = trackErrors(page);
    await openApp(page);
    await fitPage(page);
    const start = await box(page, title(page));
    await title(page).hover();
    await drag(page, 'move-title', -120, -80);
    const moved = await box(page, title(page));
    expect(moved.x).toBeLessThan(start.x - 80);
    expect(moved.y).toBeLessThan(start.y - 50);
    await flushAutosave(page);
    await page.reload();
    await page.getByRole('button', { name: /Yeni Sistem Şeması/ }).click();
    await fitPage(page);
    expect(Math.abs((await box(page, title(page))).x - moved.x)).toBeLessThan(3);
    await (await panel(page, 'Antet paneli')).getByRole('button', { name: 'Köşeye oturt' }).click();
    expect(Math.abs((await box(page, title(page))).x - start.x)).toBeLessThan(3);
    errors.expectNone();
  });

  test('antet kağıdın dışına çıkmaz; tek geri al yeter', async ({ page }) => {
    await openApp(page);
    await fitPage(page);
    const start = await box(page, title(page));
    await title(page).hover();
    await drag(page, 'move-title', -3000, -3000);
    const sheet = await box(page, paper(page));
    const moved = await box(page, title(page));
    expect(moved.x).toBeGreaterThanOrEqual(sheet.x - 1);
    expect(moved.y).toBeGreaterThanOrEqual(sheet.y - 1);
    await undoBtn(page).click();
    expect(Math.abs((await box(page, title(page))).x - start.x)).toBeLessThan(3);
  });

  test('parça listesi antetten ayrı taşınır', async ({ page }) => {
    await openApp(page);
    await placePair(page);
    await fitPage(page);
    const titleStart = await box(page, title(page));
    const listStart = await box(page, bom(page));
    await bom(page).hover();
    await drag(page, 'move-bom', -200, -60);
    expect((await box(page, bom(page))).x).toBeLessThan(listStart.x - 100);
    expect(Math.abs((await box(page, title(page))).x - titleStart.x)).toBeLessThan(3);
  });

  test('yerleşim paneli antedi, listeyi ve çerçeveyi açıp kapatır', async ({ page }) => {
    await openApp(page);
    await placePair(page);
    await fitPage(page);
    const layout = await panel(page, 'Yerleşim paneli');
    await layout.getByLabel('Antet', { exact: true }).uncheck();
    await expect(title(page)).toHaveCount(0);
    await expect(bom(page)).toBeVisible();
    await layout.getByLabel('Parça listesi').uncheck();
    await expect(bom(page)).toHaveCount(0);
    await layout.getByLabel('Çerçeve').uncheck();
    await expect(page.getByTestId('sheet-frame')).toHaveCount(0);
    for (const name of ['Antet', 'Parça listesi', 'Çerçeve']) await layout.getByLabel(name, { exact: true }).check();
    await expect(title(page)).toBeVisible();
    await expect(bom(page)).toBeVisible();
    await expect(page.getByTestId('sheet-frame')).toHaveCount(1);
  });
});
