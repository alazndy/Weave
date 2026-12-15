import { test, expect } from '@playwright/test';
import { connections, dropTemplate, nodes, openApp, portOf, trackErrors } from './helpers';

test('şekillerle genel diyagram çizilir: metin, renk, oklu bağlantı', async ({ page }) => {
  const errors = trackErrors(page);
  await openApp(page);
  await expect(page.getByTestId('shape-palette').getByRole('button')).toHaveCount(8);
  await dropTemplate(page, 'shape:terminator', 500, 300);
  await dropTemplate(page, 'shape:diamond', 800, 300);
  await expect(nodes(page)).toHaveCount(2);
  // a shape is no numbered, listed part
  await expect(page.getByTestId('number-badge')).toHaveCount(0);
  await expect(page.getByTestId('bom-table')).toHaveCount(0);

  await portOf(nodes(page).nth(0), 'right').click();
  await portOf(nodes(page).nth(1), 'left').click();
  await expect(connections(page)).toHaveCount(1);
  await expect(connections(page).first().locator('[marker-end]')).not.toHaveCount(0);

  // text from the properties panel, and by double click
  await nodes(page).nth(0).click({ position: { x: 40, y: 20 } });
  await page.getByTestId('shape-form').getByRole('textbox', { name: 'Şekil metni' }).fill('Başla');
  await page.getByTestId('shape-form').getByRole('textbox', { name: 'Şekil metni' }).blur();
  await page.getByTestId('shape-form').getByLabel('Dolgu').fill('#ffcc00');
  await expect(nodes(page).nth(0).getByTestId('shape-text')).toHaveText('Başla');
  await expect(nodes(page).nth(0).locator('svg[viewBox="0 0 100 100"] path')).toHaveAttribute('fill', '#ffcc00');
  await nodes(page).nth(1).dblclick({ position: { x: 60, y: 40 } });
  await page.getByRole('textbox', { name: 'Şekil metni' }).last().fill('Hazır mı?');
  await page.getByRole('textbox', { name: 'Şekil metni' }).last().blur();
  await expect(nodes(page).nth(1).getByTestId('shape-text')).toHaveText('Hazır mı?');
  errors.expectNone();
});
