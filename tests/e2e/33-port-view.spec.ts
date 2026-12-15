import { test, expect } from '@playwright/test';
import { CAMERA, dropTemplate, nodes, openApp, portOf, seed, trackErrors, type SeedTemplate } from './helpers';

const svg = (fill: string) => `data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" width="200" height="50"><rect width="200" height="50" fill="${fill}"/></svg>`;
const camera: SeedTemplate = {
  ...CAMERA, imageUrl: svg('green'), width: 120, height: 80,
  portView: { imageUrl: svg('red'), width: 120, height: 30, positions: { 'cam-out': { x: 80, y: 40 } } },
};

test('cihaz port görünümüyle gösterilir ve normale döner', async ({ page }) => {
  const errors = trackErrors(page);
  await seed(page, [camera]);
  await openApp(page);
  await dropTemplate(page, camera.id, 500, 300);
  await expect(nodes(page)).toHaveCount(1);
  await nodes(page).first().click();
  await expect(page.getByTestId('view-picker')).toBeVisible();
  await expect(page.locator('[data-port-id]')).toHaveCount(2);

  await page.getByTestId('view-picker').getByRole('button', { name: 'Port görünümü' }).click();
  await expect(nodes(page).first().locator('img')).toHaveAttribute('src', /red/);
  // only the port placed on that picture is there
  await expect(page.locator('[data-port-id]')).toHaveCount(1);
  await expect(portOf(nodes(page).first(), 'cam-out')).toBeVisible();
  await expect(page.getByTestId('view-picker')).toContainText('1');

  await page.getByTestId('view-picker').getByRole('button', { name: 'Normal' }).click();
  await expect(nodes(page).first().locator('img')).toHaveAttribute('src', /green/);
  await expect(page.locator('[data-port-id]')).toHaveCount(2);
  errors.expectNone();
});

test('sağ tık menüsünden port görünümüne geçilir ve normale dönülür', async ({ page }) => {
  await seed(page, [camera]);
  await openApp(page);
  await dropTemplate(page, camera.id, 500, 300);
  await nodes(page).first().click({ button: 'right' });
  await page.getByTestId('context-switch-view-port').click();
  await expect(nodes(page).first().locator('img')).toHaveAttribute('src', /red/);
  await nodes(page).first().click({ button: 'right' });
  await expect(page.getByTestId('context-switch-view-main')).toContainText('Normal');
  await page.getByTestId('context-switch-view-main').click();
  await expect(nodes(page).first().locator('img')).toHaveAttribute('src', /green/);
});

test('sağ tık: port görünümü ürünün yanına eklenir, aynı numarayı alır, listede tekrar sayılmaz', async ({ page }) => {
  await seed(page, [camera]);
  await openApp(page);
  await dropTemplate(page, camera.id, 400, 300);
  await nodes(page).first().click({ button: 'right' });
  await page.getByTestId('context-add-view-port').click();
  await expect(nodes(page)).toHaveCount(2);
  await expect(nodes(page).nth(0).locator('img')).toHaveAttribute('src', /green/);
  await expect(nodes(page).nth(1).locator('img')).toHaveAttribute('src', /red/);
  // the same number on both, and not flagged as a duplicate
  const badges = page.getByTestId('number-badge');
  await expect(badges).toHaveCount(2);
  await expect(badges.nth(0)).toHaveText(await badges.nth(1).innerText());
  // offered once only
  await nodes(page).first().click({ button: 'right' });
  await expect(page.getByTestId('context-add-view-port')).toHaveCount(0);
});
