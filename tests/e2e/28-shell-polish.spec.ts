import { test, expect } from '@playwright/test';
import { openApp, dropTemplate, leftTab, nodes, trackErrors, CAMERA } from './helpers';

test.describe('Kabuk düzeni', () => {
  test('açılış ekranına dönülür; hemen dönmek son değişikliği kaybettirmez', async ({ page }) => {
    const errors = trackErrors(page);
    await openApp(page);
    await dropTemplate(page, CAMERA.id, 450, 300);
    await leftTab(page, 'Proje');
    await page.getByRole('button', { name: 'Yeni / son projeler' }).click(); // before the autosave delay
    await page.getByRole('button', { name: 'Yeni Proje' }).click();
    await expect(nodes(page)).toHaveCount(0);
    await page.getByRole('button', { name: 'Yeni / son projeler' }).click();
    await page.getByRole('heading', { name: 'Yeni Sistem Şeması' }).last().click(); // the older of the two
    await expect(nodes(page)).toHaveCount(1);
    errors.expectNone();
  });

  test('panelde yinelenen sekme, kartta ikinci kapatma düğmesi yok', async ({ page }) => {
    await openApp(page);
    await expect(page.getByRole('tab')).toHaveCount(0);
    await dropTemplate(page, CAMERA.id, 450, 300);
    await nodes(page).first().click();
    await page.getByTestId('properties').getByRole('button', { name: 'Seçimi temizle' }).click();
    await expect(page.getByTestId('properties')).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Grupla', exact: true })).toBeDisabled();
  });

  test('görsel dışa aktarma düğmesinin adı "Kaydet" değil', async ({ page }) => {
    await openApp(page);
    const download = page.waitForEvent('download');
    await page.getByTestId('ribbon').getByRole('button', { name: 'Görüntü Dışa Aktar' }).click();
    expect((await download).suggestedFilename()).toMatch(/\.png$/);
  });

  test('yazı tipleri uygulamayla gelir, dışarıya istek gitmez', async ({ page }) => {
    const outside: string[] = [];
    page.on('request', r => { const u = new URL(r.url()); if (u.protocol.startsWith('http') && u.hostname !== 'localhost') outside.push(u.hostname); });
    await openApp(page);
    const loaded = await page.evaluate(async () => {
      await document.fonts.load('400 16px Inter', 'ğşİ');
      return [...document.fonts].some(f => f.family.includes('Inter') && f.status === 'loaded');
    });
    expect(loaded).toBe(true);
    expect(outside).toEqual([]);
  });
});
