import { test, expect } from '@playwright/test';
import { CAMERA, MONITOR, leftTab, openApp, seed, flushAutosave, trackErrors } from './helpers';

test('kütüphane: kategori, üretici, etiket düzenlenir; arama, etiket süzgeci ve gruplama çalışır', async ({ page }) => {
  const errors = trackErrors(page);
  await seed(page, [{ ...CAMERA, category: 'Kamera', manufacturer: 'Sony', tags: ['24V'] }, MONITOR]);
  await openApp(page);
  await leftTab(page, 'Kütüphane');
  const card = (name: string) => page.locator('[draggable=true]').filter({ hasText: name });
  await expect(card('Test Kamera')).toContainText('Sony · Kamera');

  // quick edit from the card menu
  await card('Test Monitör').hover();
  await card('Test Monitör').getByRole('button').first().click();
  await page.getByRole('menuitem', { name: 'Kategori ve etiketler' }).click();
  await page.getByTestId('part-info').getByLabel('Kategori').fill('Ekran');
  await page.getByTestId('part-info').getByLabel('Üretici').fill('Sony');
  await page.getByTestId('part-info').getByLabel('Etiketler').fill('24V, HDMI');
  await page.getByRole('button', { name: 'Kaydet', exact: true }).click();
  await expect(card('Test Monitör')).toContainText('Sony · Ekran');

  // tag filter and search
  await page.getByTestId('tag-filter').getByRole('button', { name: 'HDMI' }).click();
  await expect(card('Test Monitör')).toBeVisible();
  await expect(card('Test Kamera')).toHaveCount(0);
  await page.getByTestId('tag-filter').getByRole('button', { name: 'HDMI' }).click();
  await page.getByRole('textbox', { name: /^Ara/ }).fill('kamera');
  await expect(card('Test Monitör')).toHaveCount(0);
  await page.getByRole('textbox', { name: /^Ara/ }).fill('');

  // group by manufacturer: both are Sony, one group
  await page.getByRole('group', { name: 'Grupla' }).getByRole('button', { name: 'Üretici' }).click();
  await expect(page.getByTestId('part-group')).toHaveCount(1);
  await page.getByRole('group', { name: 'Grupla' }).getByRole('button', { name: 'Kategori' }).click();
  await expect(page.getByTestId('part-group')).toHaveCount(2);

  // it is kept
  await flushAutosave(page);
  await page.reload();
  await leftTab(page, 'Kütüphane');
  await expect(card('Test Monitör')).toContainText('Sony · Ekran');
  errors.expectNone();
});
