import { test, expect } from '@playwright/test';
import { CAMERA, MONITOR, leftTab, openApp, seed, flushAutosave, trackErrors, fitPage, placePair } from './helpers';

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

test('üretici parça tablosunda görünür; kimsede yoksa sütun yoktur', async ({ page }) => {
  await seed(page, [{ ...CAMERA, manufacturer: 'Sony' }, MONITOR]);
  await openApp(page);
  await fitPage(page);
  await placePair(page);
  const bom = page.getByTestId('bom-table');
  await expect(bom).toContainText('ÜRETİCİ');
  await expect(bom.getByTestId('bom-maker')).toHaveText(['Sony', '-']);
});

test('üretici hiçbir parçada yoksa parça tablosunda sütun çıkmaz', async ({ page }) => {
  await openApp(page);
  await fitPage(page);
  await placePair(page);
  await expect(page.getByTestId('bom-table')).not.toContainText('ÜRETİCİ');
});

test('düzenleyicide resimden görünüm eklenir; portlar ortak kalır; sayfada seçilir', async ({ page }) => {
  const errors = trackErrors(page);
  await seed(page, [CAMERA]);
  await openApp(page);
  await leftTab(page, 'Kütüphane');
  const card = page.locator('[draggable=true]').filter({ hasText: 'Test Kamera' });
  await card.hover();
  await card.getByRole('button').first().click();
  await page.getByRole('menuitem', { name: 'Düzenle', exact: true }).click();
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAoAAAAFCAYAAAB8ZH1oAAAAFklEQVR4nGP8z8Dwn4EIwESMolGFxCkEACEUAQcQjdPZAAAAAElFTkSuQmCC', 'base64');
  await page.getByLabel('Resim ekle').setInputFiles({ name: 'arka.png', mimeType: 'image/png', buffer: png });
  const bar = page.getByTestId('port-view-bar');
  await expect(bar.getByRole('button', { name: 'Port görünümü', exact: true })).toHaveAttribute('aria-pressed', 'true');
  // both ports of the part wait to be put on the new picture
  await expect(bar.getByRole('button', { name: 'VIDEO' })).toBeVisible();
  await bar.getByRole('button', { name: 'VIDEO' }).click();
  const img = page.locator('img[alt="Çalışma alanı"]');
  const box = (await img.boundingBox())!;
  await page.mouse.click(box.x + box.width * 0.5, box.y + box.height * 0.5);
  await expect(page.locator('[data-port-marker]')).toHaveCount(1);
  await bar.getByRole('textbox', { name: 'Görünüm adı' }).fill('Arka');
  await page.getByRole('button', { name: 'Kaydet', exact: true }).first().click();
  await card.click();
  await page.locator('[data-instance-id]').first().click({ button: 'right' });
  await expect(page.getByTestId('context-add-view-port')).toContainText('Arka');
  errors.expectNone();
});
