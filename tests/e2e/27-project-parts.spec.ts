import { test, expect, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { openApp, dropTemplate, leftTab, nodes, portOf, trackErrors, autoDialogs, CAMERA, MONITOR } from './helpers';

const card = (page: Page, name: string) => page.getByTitle(name);
const openFile = async (page: Page, project: unknown) => {
  await leftTab(page, 'Proje');
  await page.locator('input[type=file][accept*=".weave"]').first().setInputFiles({
    name: 'p.weave', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(project)),
  });
};
const saved = async (page: Page) => {
  await leftTab(page, 'Proje');
  const download = page.waitForEvent('download');
  await page.getByTestId('side-panel').getByRole('button', { name: 'Kaydet', exact: true }).click();
  return JSON.parse(readFileSync(await (await download).path(), 'utf8')) as { templates: { id: string }[] };
};

test.describe('Projenin kendi parçaları', () => {
  test('kütüphane değişince cihazlar kalır', async ({ page }) => {
    const errors = trackErrors(page);
    autoDialogs(page, 'İkinci');
    await openApp(page);
    await dropTemplate(page, CAMERA.id, 450, 300);
    await page.getByRole('button', { name: 'Yeni kütüphane' }).click();
    await expect(page.getByText('Bileşen yok')).toBeVisible();
    await expect(nodes(page)).toHaveCount(1);
    await expect(portOf(nodes(page).first(), 'cam-out')).toBeVisible();
    errors.expectNone();
  });

  test('kayıt dosyasında yalnızca kullanılan parçalar var', async ({ page }) => {
    await openApp(page);
    await dropTemplate(page, CAMERA.id, 450, 300);
    expect((await saved(page)).templates.map(t => t.id)).toEqual([CAMERA.id]);
  });

  test('dosya açmak kütüphaneyi değiştirmez; düğme yalnızca eksikleri ekler', async ({ page }) => {
    autoDialogs(page);
    await openApp(page, [CAMERA]);
    const place = (id: string, templateId: string, x: number) => ({ id, templateId, x, y: 200, width: 100, height: 100 });
    await openFile(page, {
      templates: [{ ...CAMERA, name: 'Eski Kamera' }, MONITOR],
      pages: [{ id: 'p1', name: 'S', instances: [place('i1', CAMERA.id, 100), place('i2', MONITOR.id, 400)] }],
    });
    await expect(nodes(page)).toHaveCount(2);
    await leftTab(page, 'Kütüphane');
    await expect(card(page, CAMERA.name)).toBeVisible();
    await expect(card(page, 'Eski Kamera')).toHaveCount(0);
    await expect(card(page, MONITOR.name)).toHaveCount(0);

    await leftTab(page, 'Proje');
    await page.getByRole('button', { name: 'Projedeki parçaları kütüphaneme ekle' }).click();
    await leftTab(page, 'Kütüphane');
    await expect(card(page, MONITOR.name)).toBeVisible();
    await expect(card(page, CAMERA.name)).toBeVisible();
    await expect(card(page, 'Eski Kamera')).toHaveCount(0);
  });

  test('tuvaldeki cihazdan silinen port kütüphanede de silinir', async ({ page }) => {
    await openApp(page);
    await dropTemplate(page, CAMERA.id, 450, 300);
    await nodes(page).first().click();
    const before = CAMERA.ports.length;
    await page.getByTestId('properties').getByRole('button', { name: 'Portu sil' }).first().click();
    await expect(card(page, CAMERA.name)).toContainText(`${before - 1} P`);
    await expect(nodes(page).first().locator('[data-port-id]')).toHaveCount(before - 1);
  });
});
