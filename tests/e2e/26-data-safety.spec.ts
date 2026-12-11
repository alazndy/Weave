import { test, expect } from '@playwright/test';
import { openApp, dropTemplate, flushAutosave, leftTab, nodes, trackErrors, autoDialogs, CAMERA } from './helpers';

test.describe('Veri güvenliği', () => {
  test('otomatik kayıt eski projeleri silmez', async ({ page }) => {
    await openApp(page);
    await flushAutosave(page);
    await page.evaluate(() => new Promise<void>(res => {
      const r = indexedDB.open('weave');
      r.onsuccess = () => {
        const tx = r.result.transaction('projects', 'readwrite');
        for (let i = 0; i < 25; i++) tx.objectStore('projects').put({ id: 'old' + i, name: 'Eski ' + i, updatedAt: '2020-01-01', data: {} });
        tx.oncomplete = () => res();
      };
    }));
    await dropTemplate(page, CAMERA.id, 450, 300);
    await flushAutosave(page);
    const count = await page.evaluate(() => new Promise<number>(res => {
      const r = indexedDB.open('weave');
      r.onsuccess = () => {
        const q = r.result.transaction('projects').objectStore('projects').count();
        q.onsuccess = () => res(q.result);
      };
    }));
    expect(count).toBe(26);
  });

  const openFile = async (page: import('@playwright/test').Page, project: unknown) => {
    await leftTab(page, 'Proje');
    await page.locator('input[type=file][accept*=".weave"]').first().setInputFiles({
      name: 'p.weave', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(project)),
    });
  };

  test('listeleri eksik sayfa boş olarak açılır', async ({ page }) => {
    const errors = trackErrors(page);
    autoDialogs(page);
    await openApp(page);
    await openFile(page, { templates: [], pages: [{ id: 'p1', name: 'Eksik sayfa' }] });
    await expect(page.getByTestId('page-tab').first()).toContainText('Eksik sayfa');
    await expect(nodes(page)).toHaveCount(0);
    errors.expectNone();
  });

  for (const [name, project] of Object.entries({
    'liste yerine yazı': { templates: [], pages: [{ id: 'p1', instances: 'x' }] },
    'boş sayfa kaydı': { templates: [], pages: [null] },
    'portsuz cihaz tanımı': { templates: [{ id: 't' }], pages: [{ id: 'p1' }] },
  })) {
    test(`bozuk dosya reddedilir: ${name}`, async ({ page }) => {
      const errors = trackErrors(page);
      const dialogs = autoDialogs(page);
      await openApp(page);
      await dropTemplate(page, CAMERA.id, 450, 300);
      await openFile(page, project);
      await expect.poll(() => dialogs.map(d => d.message)).toContain('Geçersiz proje dosyası.');
      await expect(nodes(page)).toHaveCount(1); // the open project is untouched
      errors.expectNone();
    });
  }
});
