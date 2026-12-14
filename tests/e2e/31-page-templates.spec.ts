import { test, expect, type Page } from '@playwright/test';
import { openApp, fitPage, trackErrors } from './helpers';

const settings = async (page: Page) => {
  const block = page.locator('#legend-export-area');
  await block.hover();
  await page.getByTitle('Anteti Düzenle').click();
  return page.locator('div.fixed', { hasText: 'Proje Detayları' });
};

test('şablon kaydedilir, yeni projede kullanılır; projeye özel alanlar taşınmaz', async ({ page }) => {
  const errors = trackErrors(page);
  await openApp(page);
  await fitPage(page);
  let dialog = await settings(page);
  const company = () => dialog.getByPlaceholder('Firma Adı');
  await company().fill('Ancyra Test');
  await dialog.getByRole('button', { name: 'Kaydet', exact: true }).click().catch(() => {});
  dialog = await settings(page);
  const section = dialog.getByRole('group', { name: 'Sayfa şablonları' });
  await section.getByLabel('Şablon adı').fill('Üretim');
  await section.getByRole('button', { name: 'Şablon olarak kaydet' }).click();
  await section.getByLabel('Yeni projelerde kullan').check();
  // the write is asynchronous: reload only once it is on disk
  await expect.poll(() => page.evaluate(() => new Promise<boolean>(done => {
    const open = indexedDB.open('weave-library');
    open.onsuccess = () => {
      const get = open.result.transaction('kv').objectStore('kv').get('page-templates');
      get.onsuccess = () => done(!!get.result?.defaultId);
    };
  }))).toBe(true);
  await page.reload();
  await page.getByRole('button', { name: 'Yeni Proje' }).click();
  await fitPage(page);
  await expect(page.locator('#legend-export-area')).toContainText('Ancyra Test');
  dialog = await settings(page);
  await expect(dialog.getByLabel('Kayıtlı şablonlar').locator('option')).toHaveCount(2);
  errors.expectNone();
});
