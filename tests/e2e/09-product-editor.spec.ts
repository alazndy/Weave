import { test, expect, type Page } from '@playwright/test';
import { deflateSync } from 'node:zlib';
import { openApp, trackErrors, nodes, dropTemplate, CAMERA, portOf, libraryIdOf } from './helpers';

/** Builds a solid-colour PNG without any image library. */
function makePng(w: number, h: number): Buffer {
  const crcTable = Array.from({ length: 256 }, (_, n) => {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    return c >>> 0;
  });
  const crc = (buf: Buffer) => {
    let c = 0xffffffff;
    for (const b of buf) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  };
  const chunk = (type: string, data: Buffer) => {
    const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
    const body = Buffer.concat([Buffer.from(type), data]);
    const c = Buffer.alloc(4); c.writeUInt32BE(crc(body));
    return Buffer.concat([len, body, c]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2;
  const row = Buffer.concat([Buffer.from([0]), Buffer.alloc(w * 3, 200)]);
  const raw = Buffer.concat(Array.from({ length: h }, () => row));
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0)),
  ]);
}

const upload = async (page: Page) => {
  await page.getByRole('button', { name: 'Yeni bileşen' }).click();
  await page.locator('input[type=file][accept*=".png"]').setInputFiles({
    name: 'part.png', mimeType: 'image/png', buffer: makePng(300, 200),
  });
  await expect(page.getByRole('heading', { name: /Ön İşleme/ })).toBeVisible();
};

const toPorts = async (page: Page) => {
  await page.getByRole('button', { name: /Tamamla ve İlerle/ }).click();
  await expect(page.getByAltText('Çalışma alanı')).toBeVisible();
};

test.describe('Ürün editörü', () => {
  test('Yeni bileşen yükleme ekranını açar, Kapat ile kapanır', async ({ page }) => {
    await openApp(page);
    await page.getByRole('button', { name: 'Yeni bileşen' }).click();
    await expect(page.getByRole('heading', { name: 'Görsel Yükleme' })).toBeVisible();
    await page.getByRole('button', { name: 'Kapat' }).click();
    await expect(page.getByRole('heading', { name: 'Görsel Yükleme' })).toBeHidden();
  });

  test('görsel yüklenince ön işleme aşamasına geçilir', async ({ page }) => {
    const errors = trackErrors(page);
    await openApp(page);
    await upload(page);
    errors.expectNone();
  });

  test('döndür, geri al ve yinele çalışır', async ({ page }) => {
    await openApp(page);
    await upload(page);
    const undo = page.locator('button[title*="Geri Al (Ctrl"]').first();
    const redo = page.locator('button[title*="İleri Al"]').first();
    await expect(undo).toBeDisabled();
    await page.getByRole('button', { name: 'Sağa Çevir' }).click();
    await expect(undo).toBeEnabled();
    await page.getByRole('button', { name: 'Sola Çevir' }).click();
    await undo.click();
    await expect(redo).toBeEnabled();
    await redo.click();
  });

  test('araç düğmeleri (Seç, Sil, Ölç, Tara) seçilebilir', async ({ page }) => {
    await openApp(page);
    await upload(page);
    for (const t of ['Sil', 'Ölç', 'Tara', 'Seç']) {
      await page.getByTitle(t, { exact: true }).click();
    }
  });

  test('seçim yapıp kırp uygulanır', async ({ page }) => {
    await openApp(page);
    await upload(page);
    const overlay = page.locator('canvas').nth(1);
    const b = (await overlay.boundingBox())!;
    await page.mouse.move(b.x + 20, b.y + 20);
    await page.mouse.down();
    await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 5 });
    await page.mouse.up();
    await page.getByRole('button', { name: /Kırp/ }).click();
    await expect(page.getByRole('heading', { name: /Ön İşleme/ })).toBeVisible();
  });

  test('Dosya Değiştir yükleme ekranına döner', async ({ page }) => {
    await openApp(page);
    await upload(page);
    await page.getByRole('button', { name: 'Dosya Değiştir' }).click();
    await expect(page.getByRole('heading', { name: 'Görsel Yükleme' })).toBeVisible();
  });

  test('port ekle, düzenle, kaydet; ürün kütüphaneye ve tuvale girer', async ({ page }) => {
    const errors = trackErrors(page);
    await openApp(page);
    await upload(page);
    await toPorts(page);

    await page.getByPlaceholder('Örn: Motor Sürücü').fill('Yeni Sensör');
    await page.getByPlaceholder('Örn: MTR-001').fill('SNS-9');

    const img = page.getByAltText('Çalışma alanı');
    const b = (await img.boundingBox())!;
    await img.click({ position: { x: b.width * 0.8, y: b.height * 0.5 } });
    await page.getByTitle('Port 1').click();
    const popover = page.getByTestId('port-popover');
    await expect(popover).toBeVisible();
    await popover.getByRole('textbox').first().fill('SİNYAL');
    await popover.getByRole('button', { name: 'Kaydet' }).click();
    await expect(page.getByTitle('SİNYAL')).toBeVisible();

    await page.locator('div.fixed.z-\\[110\\]').getByRole('button', { name: 'Kaydet', exact: true }).last().click();
    await expect(page.getByTitle('Yeni Sensör')).toBeVisible();

    await dropTemplate(page, await libraryIdOf(page, 'Yeni Sensör'), 450, 300);
    await expect(nodes(page)).toHaveCount(1);
    errors.expectNone();
  });

  test('eklenen port silinebilir', async ({ page }) => {
    await openApp(page);
    await upload(page);
    await toPorts(page);
    const img = page.getByAltText('Çalışma alanı');
    const b = (await img.boundingBox())!;
    await img.click({ position: { x: b.width * 0.3, y: b.height * 0.4 } });
    await page.getByTitle('Port 1').click();
    const popover = page.getByTestId('port-popover');
    await popover.locator('button:has(svg.lucide-trash-2)').click();
    await expect(page.getByTitle('Port 1')).toHaveCount(0);
  });

  test('mevcut ürün sağ tık > Ürünü Düzenle ile düzenlenir', async ({ page }) => {
    await openApp(page);
    await dropTemplate(page, CAMERA.id, 450, 300);
    await nodes(page).first().click({ button: 'right' });
    await page.getByRole('button', { name: 'Ürünü Düzenle' }).click();
    await expect(page.getByRole('heading', { name: 'Ürün Düzenle' })).toBeVisible();
    await page.getByPlaceholder('Örn: Motor Sürücü').fill('Kamera v2');
    await page.locator('div.fixed.z-\\[110\\]').getByRole('button', { name: 'Kaydet', exact: true }).last().click();
    await expect(nodes(page).first()).toContainText('Kamera v2');
    await expect(portOf(nodes(page).first(), 'cam-out')).toBeAttached();
  });
});

test.describe('Port düzenleme kutusu konumu', () => {
  const SPOTS: [string, number, number][] = [
    ['sol kenar', 0.03, 0.5], ['sağ kenar', 0.97, 0.5], ['üst kenar', 0.5, 0.03],
    ['alt kenar', 0.5, 0.97], ['sağ alt köşe', 0.97, 0.97], ['sol üst köşe', 0.03, 0.03],
  ];

  for (const [label, w, h] of [['küçük görsel', 300, 200], ['büyük görsel', 1600, 1200]] as const) {
    test(`kutu her zaman ekranda ve üstte kalır (${label})`, async ({ page }) => {
      await openApp(page);
      await page.getByRole('button', { name: 'Yeni bileşen' }).click();
      await page.locator('input[type=file][accept*=".png"]').setInputFiles({ name: 'p.png', mimeType: 'image/png', buffer: makePng(w, h) });
      await page.getByRole('button', { name: /Tamamla ve İlerle/ }).click();
      const img = page.getByAltText('Çalışma alanı');
      await expect(img).toBeVisible();
      const box = (await img.boundingBox())!;

      let n = 0;
      for (const [spot, fx, fy] of SPOTS) {
        n++;
        await img.click({ position: { x: box.width * fx, y: box.height * fy } });
        await page.getByTitle(`Port ${n}`).click();
        const pop = page.getByTestId('port-popover');
        await expect(pop).toBeVisible();
        const r = await pop.evaluate((el, markerTitle) => {
          const b = el.getBoundingClientRect();
          const marker = document.querySelector(`[title="${markerTitle}"]`)!.getBoundingClientRect();
          const probes = [[.1, .1], [.9, .1], [.5, .5], [.1, .9], [.9, .9]];
          const covered = probes.some(([fx2, fy2]) => {
            const top = document.elementFromPoint(b.left + b.width * fx2, b.top + b.height * fy2);
            return !top || !el.contains(top);
          });
          const mx = marker.left + marker.width / 2, my = marker.top + marker.height / 2;
          return {
            l: b.left, t: b.top, r: b.right, b: b.bottom, vw: innerWidth, vh: innerHeight, covered,
            overMarker: mx >= b.left && mx <= b.right && my >= b.top && my <= b.bottom,
          };
        }, `Port ${n}`);
        expect(r.l, spot).toBeGreaterThanOrEqual(0);
        expect(r.t, spot).toBeGreaterThanOrEqual(0);
        expect(r.r, spot).toBeLessThanOrEqual(r.vw);
        expect(r.b, spot).toBeLessThanOrEqual(r.vh);
        expect(r.covered, `${spot}: kutu bir panelin arkasında`).toBe(false);
        expect(r.overMarker, `${spot}: kutu portu örtüyor`).toBe(false);
        // Save closes the popover; the next port can then be added.
        await pop.getByRole('button', { name: 'Kaydet' }).click();
        await expect(pop).toBeHidden();
      }
    });
  }

  test('güç alanları açılınca kutu büyür ve yine ekranda kalır', async ({ page }) => {
    await openApp(page);
    await page.getByRole('button', { name: 'Yeni bileşen' }).click();
    await page.locator('input[type=file][accept*=".png"]').setInputFiles({ name: 'p.png', mimeType: 'image/png', buffer: makePng(300, 200) });
    await page.getByRole('button', { name: /Tamamla ve İlerle/ }).click();
    const img = page.getByAltText('Çalışma alanı');
    const box = (await img.boundingBox())!;
    await img.click({ position: { x: box.width * 0.5, y: box.height * 0.9 } });
    await page.getByTitle('Port 1').click();
    const pop = page.getByTestId('port-popover');
    await pop.getByText('Güç', { exact: true }).click();
    await expect(pop.getByPlaceholder('Voltaj (5V)')).toBeVisible();
    const b = (await pop.boundingBox())!;
    const vp = page.viewportSize()!;
    expect(b.y).toBeGreaterThanOrEqual(0);
    expect(b.y + b.height).toBeLessThanOrEqual(vp.height);
    await expect(pop.getByRole('button', { name: 'Kaydet' })).toBeInViewport();
  });
});



test.describe('Silgi imleci', () => {
  test('silgi halkası görünür kalır: basılıyken ve bıraktıktan sonra da', async ({ page }) => {
    await openApp(page);
    await upload(page);
    await page.getByRole('button', { name: 'Sil', exact: true }).first().click();
    const overlay = page.locator('canvas').last();
    const box = (await overlay.boundingBox())!;
    const cx = box.x + box.width / 2, cy = box.y + box.height / 2;
    // overlay kanvasında, imleç çevresinde opak (halka) piksel sayısı
    const ringPixels = () => overlay.evaluate((c: HTMLCanvasElement) => {
      const d = c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data;
      let n = 0;
      for (let i = 3; i < d.length; i += 4) if (d[i] > 200) n++;
      return n;
    });
    await page.mouse.move(cx, cy, { steps: 3 });
    await expect.poll(ringPixels).toBeGreaterThan(50);
    await page.mouse.down();
    await page.mouse.move(cx + 20, cy + 10, { steps: 3 });
    await expect.poll(ringPixels).toBeGreaterThan(50);       // sürüklerken kaybolmaz
    await page.mouse.up();
    await page.waitForTimeout(400);                           // görüntü yeniden yüklenirken
    await expect.poll(ringPixels).toBeGreaterThan(50);       // bıraktıktan sonra kaybolmaz
  });
});

test('editörde porta pin bilgisi girilir ve ürünle birlikte saklanır', async ({ page }) => {
  await openApp(page);
  await upload(page);
  await toPorts(page);
  const img = page.getByAltText('Çalışma alanı');
  await img.click({ position: { x: 40, y: 40 } });
  await page.getByTitle('Port 1').click();
  await page.getByRole('button', { name: /Port detayı/ }).click();
  const dlg = page.getByTestId('port-detail-dialog');
  await dlg.getByRole('button', { name: 'Satır ekle' }).click();
  await dlg.getByLabel('Görevi 1').fill('CAN-H');
  await dlg.getByRole('button', { name: 'Tamam' }).click();
  await page.getByTestId('port-popover').getByRole('button', { name: 'Kaydet' }).click();
  await page.getByTitle('Port 1').click();
  await page.getByRole('button', { name: /Port detayı/ }).click();
  await expect(dlg.getByLabel('Görevi 1')).toHaveValue('CAN-H');
});
