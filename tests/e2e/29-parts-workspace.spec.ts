import { test, expect, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { openApp, dropTemplate, nodes, undoBtn, trackErrors, CAMERA } from './helpers';

const workspace = (page: Page) => page.getByTestId('parts-workspace');
const ribbon = (page: Page) => page.getByTestId('ribbon');
const open = (page: Page) => page.getByRole('button', { name: '3D modeller' }).click();
const pick = async (page: Page, name: 'Şema' | '3D Parça') => {
  await page.getByTitle('Çalışma alanı').click();
  await page.getByRole('menuitem', { name }).click();
};

test.describe('3D Parça çalışma alanı', () => {
  test('pencere değil çalışma alanı açılır; şeritte yalnızca kendi araçları var', async ({ page }) => {
    const errors = trackErrors(page);
    await openApp(page);
    await pick(page, '3D Parça');
    await expect(workspace(page)).toBeVisible();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    for (const name of ['Model ekle', 'Port ekle', 'Çizim oluştur']) await expect(ribbon(page).getByRole('button', { name })).toBeVisible();
    for (const name of ['Manuel Rota', 'Grupla', 'PDF olarak dışa aktar']) await expect(ribbon(page).getByRole('button', { name: new RegExp(name) })).toHaveCount(0);
    await pick(page, 'Şema');
    await expect(workspace(page)).toHaveCount(0);
    await expect(ribbon(page).getByRole('button', { name: /Manuel Rota/ })).toBeVisible();
    errors.expectNone();
  });

  test('çalışma alanında klavye şemayı değiştirmez', async ({ page }) => {
    await openApp(page);
    await dropTemplate(page, CAMERA.id, 450, 300);
    await nodes(page).first().click();
    await open(page);
    await expect(workspace(page)).toBeVisible(); // it loads on first use
    await page.keyboard.press('Delete');
    await page.keyboard.press('Control+z');
    await expect(undoBtn(page)).toBeDisabled();
    await page.keyboard.press('Escape');
    await expect(nodes(page)).toHaveCount(1);
  });

  test('pencereye bırakılan dosya yeniden açınca bir daha eklenmez', async ({ page }) => {
    await openApp(page);
    const data = await page.evaluateHandle(bytes => {
      const dt = new DataTransfer();
      dt.items.add(new File([new Uint8Array(bytes)], 'dropped.step'));
      return dt;
    }, [...readFileSync('tests/fixtures/plate.step')]);
    await page.dispatchEvent('body', 'drop', { dataTransfer: data });
    const item = workspace(page).getByRole('button', { name: 'dropped' });
    await expect(item).toBeVisible({ timeout: 30_000 });
    await page.keyboard.press('Escape');
    await open(page);
    await expect(workspace(page).getByText('60 × 40 × 10 mm')).toBeVisible({ timeout: 30_000 });
    await expect(item).toHaveCount(1);
  });
});
