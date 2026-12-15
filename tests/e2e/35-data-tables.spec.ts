import { test, expect, type Page } from '@playwright/test';
import { dropTemplate, fitPage, nodes, openApp, trackErrors } from './helpers';

const settings = async (page: Page) => {
  const block = page.locator('#legend-export-area');
  await block.hover();
  await page.getByTitle('Anteti Düzenle').click();
  return page.locator('div.fixed', { hasText: 'Proje Detayları' });
};

const csv = (text: string) => ({ name: 'parçalar.csv', mimeType: 'text/csv', buffer: Buffer.from(text) });

test('tablo eklenir, şekil bir satıra bağlanır, yazıdaki {Sütun} değişir, yenilenince güncellenir', async ({ page }) => {
  const errors = trackErrors(page);
  await openApp(page);
  await fitPage(page);
  let dialog = await settings(page);
  await dialog.getByLabel('Dosya ekle', { exact: true }).setInputFiles(csv('Kod;Ad;Güç\n101;Kamera;12\n102;Monitör;30\n'));
  const table = dialog.getByTestId('data-table');
  await expect(table).toContainText('parçalar');
  await expect(table).toContainText('2 satır, 3 sütun');
  await dialog.getByRole('button', { name: 'Kaydet' }).click();

  await dropTemplate(page, 'shape:rect', 600, 300);
  await expect(nodes(page)).toHaveCount(1);
  await nodes(page).first().click();
  const binding = page.getByTestId('data-binding');
  await binding.getByLabel('Tablo').selectOption({ label: 'parçalar' });
  await binding.getByLabel('Satır').selectOption('102');
  // a bound shape without text shows its key; then a text with tokens
  await expect(nodes(page).first().getByTestId('shape-text')).toHaveText('102');
  const text = page.getByTestId('shape-form').getByRole('textbox', { name: 'Şekil metni' });
  await text.fill('{Ad} – {Güç} W {Yok}');
  await text.blur();
  await expect(nodes(page).first().getByTestId('shape-text')).toHaveText('Monitör – 30 W {Yok}');

  // refresh from a changed file: the same key shows the new value
  await page.mouse.click(450, 170); // empty canvas: closes the properties card
  dialog = await settings(page);
  const chooser = page.waitForEvent('filechooser');
  await dialog.getByRole('button', { name: 'Yenile' }).click();
  await (await chooser).setFiles(csv('Kod;Ad;Güç\n101;Kamera;12\n102;Monitör;45\n'));
  await expect(dialog.getByTestId('data-table')).toContainText('2 satır');
  await dialog.getByRole('button', { name: 'Kaydet' }).click();
  await expect(nodes(page).first().getByTestId('shape-text')).toHaveText('Monitör – 45 W {Yok}');
  errors.expectNone();
});

test('okunamayan dosya uyarı verir, tablo eklenmez', async ({ page }) => {
  await openApp(page);
  await fitPage(page);
  const dialog = await settings(page);
  const message = new Promise<string>(done => page.once('dialog', d => { done(d.message()); d.accept(); }));
  await dialog.getByLabel('Dosya ekle', { exact: true }).setInputFiles({ name: 'x.xlsx', mimeType: 'application/octet-stream', buffer: Buffer.from('bu bir xlsx değil') });
  expect(await message).toContain('okunamadı');
  await expect(dialog.getByTestId('data-table')).toHaveCount(0);
});

test('tablodan toplu şekil: her satıra bir şekil, metni o satırdan', async ({ page }) => {
  const errors = trackErrors(page);
  await openApp(page);
  await fitPage(page);
  await expect(page.getByRole('button', { name: 'Tablodan şekil üret' })).toHaveCount(0);
  const dialog = await settings(page);
  await dialog.getByLabel('Dosya ekle', { exact: true }).setInputFiles(csv('Kod;Ad\n101;Kamera\n102;Monitör\n102;Tekrar\n;Boş\n103;Kayıt\n'));
  await dialog.getByRole('button', { name: 'Kaydet' }).click();

  await page.getByRole('button', { name: 'Tablodan şekil üret' }).click();
  const bulk = page.getByTestId('bulk-shapes');
  await bulk.getByLabel('Şekil metni').fill('{Kod} {Ad}');
  await page.getByRole('button', { name: '3 şekil oluştur' }).click();
  await expect(page.getByRole('status')).toContainText('3 şekil oluşturuldu');
  await expect(page.getByRole('status')).toContainText('2 satır atlandı');
  await page.getByRole('button', { name: 'Kapat', exact: true }).click();
  await expect(nodes(page)).toHaveCount(3);
  await expect(page.getByTestId('shape-text')).toHaveText(['101 Kamera', '102 Monitör', '103 Kayıt']);
  errors.expectNone();
});
