import { test, expect, type Page } from '@playwright/test';
import { nodes, openApp, trackErrors } from './helpers';

/** One-page 600x400 PDF with a filled 200x200 black square at (100,100) in top-left coordinates. */
function makePdf(content = '0 0 0 rg 100 100 200 200 re f', resources = ''): Buffer {
  const objs = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 600 400] /Contents 4 0 R /Resources << ${resources} >> >>`,
    `<< /Length ${content.length} >>\nstream\n${content}\nendstream`,
  ];
  let out = '%PDF-1.4\n';
  const offsets: number[] = [];
  objs.forEach((o, i) => { offsets.push(out.length); out += `${i + 1} 0 obj\n${o}\nendobj\n`; });
  const xref = out.length;
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n`;
  offsets.forEach(o => { out += `${String(o).padStart(10, '0')} 00000 n \n`; });
  out += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
  return Buffer.from(out, 'latin1');
}

const work = (page: Page) => page.locator('canvas').first();
const overlay = (page: Page) => page.locator('canvas').nth(1);
const size = (page: Page) => work(page).evaluate((c: HTMLCanvasElement) => ({ w: c.width, h: c.height }));
const luma = (page: Page, x: number, y: number) =>
  work(page).evaluate((c: HTMLCanvasElement, [px, py]) => {
    const d = c.getContext('2d')!.getImageData(px, py, 1, 1).data;
    return Math.round((d[0] + d[1] + d[2]) / 3);
  }, [x, y]);

/** Drag on the overlay using coordinates of the working render. */
async function drag(page: Page, from: [number, number], to: [number, number]) {
  const box = (await overlay(page).boundingBox())!;
  const { w, h } = await size(page);
  const at = ([x, y]: [number, number]) => ({ x: box.x + (x * box.width) / w, y: box.y + (y * box.height) / h });
  const a = at(from), b = at(to);
  await page.mouse.move(a.x, a.y);
  await page.mouse.down();
  await page.mouse.move((a.x + b.x) / 2, (a.y + b.y) / 2, { steps: 4 });
  await page.mouse.move(b.x, b.y, { steps: 4 });
  await page.mouse.up();
}

const openPdf = async (page: Page) => {
  await openApp(page);
  await page.getByRole('button', { name: 'Yeni bileşen' }).click();
  await page.locator('input[type=file][accept*=".pdf"]').setInputFiles({ name: 'part.pdf', mimeType: 'application/pdf', buffer: makePdf() });
  await expect(page.getByRole('heading', { name: /Ön İşleme/ })).toBeVisible();
  // these tests cover the pixel editor; the object editor has its own below
  await page.getByRole('button', { name: 'Piksel düzenleyici' }).click();
  await expect.poll(async () => (await size(page)).w).toBeGreaterThan(1000);
};

test.describe('PDF yükleme (çözünürlükten bağımsız)', () => {
  test.describe.configure({ timeout: 90000 }); // vector re-renders are CPU heavy when suites run in parallel
  test('PDF vektörden yüksek çözünürlükte çizilir', async ({ page }) => {
    const errors = trackErrors(page);
    await openPdf(page);
    expect(await size(page)).toEqual({ w: 2400, h: 1600 });
    expect(await luma(page, 800, 800)).toBeLessThan(40);   // square is black
    expect(await luma(page, 100, 100)).toBeGreaterThan(240); // page is white
    errors.expectNone();
  });

  test('kırpınca PDF yeniden çizilir: görüntü bulanıklaşmaz, çözünürlük artar', async ({ page }) => {
    await openPdf(page);
    await drag(page, [400, 400], [800, 800]);              // 400px = 100 pt at scale 4
    await page.getByRole('button', { name: /Kırp/ }).click();
    // 100pt wide area renders at the 8x cap => 800px (a bitmap crop would stay at 400px)
    await expect.poll(async () => Math.abs((await size(page)).w - 800)).toBeLessThan(12);
    expect(await luma(page, 400, 400)).toBeLessThan(40);
  });

  test('silinen alanlar kırpmadan sonra da silik kalır', async ({ page }) => {
    await openPdf(page);
    await page.getByTitle('Sil', { exact: true }).click();
    await drag(page, [700, 800], [900, 800]);              // erase through the middle of the square
    expect(await luma(page, 800, 800)).toBeGreaterThan(240);

    await page.getByTitle('Seç', { exact: true }).click();
    await drag(page, [350, 350], [1250, 1250]);
    await page.getByRole('button', { name: /Kırp/ }).click();
    await expect.poll(async () => Math.abs((await size(page)).w - 1800)).toBeLessThan(25); // 225pt at 8x
    expect(await luma(page, 900, 900)).toBeGreaterThan(240);  // erased spot stays white
    expect(await luma(page, 150, 150)).toBeLessThan(40);      // untouched part stays black
  });

  test('silinen alanlar döndürmeden sonra da yerinde kalır', async ({ page }) => {
    await openPdf(page);
    await page.getByTitle('Sil', { exact: true }).click();
    await drag(page, [700, 800], [900, 800]);
    await page.getByRole('button', { name: 'Sağa Çevir' }).click();
    await expect.poll(async () => (await size(page)).h).toBeGreaterThan((await size(page)).w - 1);
    const { w, h } = await size(page);
    expect(h).toBeGreaterThan(w);
    // page centre (300,200 pt) is inside the erased stripe, wherever it ends up after rotating
    expect(await luma(page, Math.round(w / 2), Math.round(h / 2))).toBeGreaterThan(240);
  });

  test('geri al ve yinele kırpma ve silmeyi birlikte yönetir', async ({ page }) => {
    await openPdf(page);
    await page.getByTitle('Sil', { exact: true }).click();
    await drag(page, [700, 800], [900, 800]);
    await page.getByTitle('Seç', { exact: true }).click();
    await drag(page, [350, 350], [1250, 1250]);
    await page.getByRole('button', { name: /Kırp/ }).click();
    await expect.poll(async () => Math.abs((await size(page)).w - 1800)).toBeLessThan(25);

    await page.locator('button[title*="Geri Al (Ctrl"]').first().click();      // undo crop
    await expect.poll(async () => (await size(page)).w).toBe(2400);
    expect(await luma(page, 800, 800)).toBeGreaterThan(240);          // erasure still there
    await page.locator('button[title*="Geri Al (Ctrl"]').first().click();      // undo erase
    await expect.poll(async () => luma(page, 800, 800)).toBeLessThan(40);
    await page.locator('button[title*="İleri"]').first().click();     // redo erase
    await expect.poll(async () => luma(page, 800, 800)).toBeGreaterThan(240);
  });

  test('Tamamla: ürün görseli yüksek çözünürlükte vektörden üretilir', async ({ page }) => {
    await openPdf(page);
    await page.getByTitle('Sil', { exact: true }).click();
    await drag(page, [700, 800], [900, 800]);
    await page.getByRole('button', { name: /Tamamla ve İlerle/ }).click();
    const img = page.getByAltText('Çalışma alanı');
    await expect(img).toBeVisible();
    const natural = await img.evaluate((i: HTMLImageElement) => ({ w: i.naturalWidth, h: i.naturalHeight }));
    expect(natural.w).toBe(4096);                              // far above the 2400px working size
    expect(natural.h).toBeGreaterThan(2700);
  });
});

/** A square outline, two separate lines and two words in a font the file does not carry. */
const drawing = () => makePdf(
  '2 w 100 100 200 200 re S 350 100 m 550 100 l S 350 200 m 550 200 l S BT /F1 40 Tf 100 340 Td (PART NAME) Tj ET BT /F1 40 Tf 350 300 Td (NOTE) Tj ET',
  '/Font << /F1 << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> >>',
);

test.describe('PDF nesne olarak düzenlenir', () => {
  const open = async (page: Page) => {
    await openApp(page);
    await page.getByRole('button', { name: 'Yeni bileşen' }).click();
    await page.locator('input[type=file][accept*=".pdf"]').setInputFiles({ name: 'd.pdf', mimeType: 'application/pdf', buffer: drawing() });
    await expect(page.getByTestId('vector-pdf-editor')).toBeVisible({ timeout: 30_000 });
  };
  const objects = (page: Page) => page.locator('[data-object]');
  const letters = (page: Page) => page.locator('[data-text]');

  test('çizgi ve yazı tek tek silinir, geri alınır, sonuç vektör görsel olur', async ({ page }) => {
    const errors = trackErrors(page);
    await open(page);
    await expect(letters(page)).toHaveCount('PARTNAMENOTE'.length);
    await expect(objects(page)).toHaveCount(3 + 'PARTNAMENOTE'.length);
    // one line: click it, delete it
    const line = objects(page).filter({ has: page.locator('path[d^="M350 200"]') });
    await line.locator('path').last().click({ force: true });
    await page.keyboard.press('Delete');
    await expect(objects(page)).toHaveCount(2 + 'PARTNAMENOTE'.length);
    // one letter stands for its whole word
    await letters(page).last().click({ force: true });
    await page.getByRole('button', { name: 'Sil', exact: true }).click();
    await expect(letters(page)).toHaveCount('PARTNAME'.length);
    await page.getByRole('button', { name: 'Geri al', exact: true }).click();
    await expect(letters(page)).toHaveCount('PARTNAMENOTE'.length);
    await page.getByRole('button', { name: 'Tüm yazıları sil' }).click();
    await expect(letters(page)).toHaveCount(0);
    await expect(objects(page)).toHaveCount(2);
    await page.getByRole('button', { name: 'Devam' }).click();
    const picture = page.locator('img[src^="data:image/svg+xml;charset=utf-8"]');
    await expect(picture.first()).toBeVisible();
    const svg = decodeURIComponent((await picture.first().getAttribute('src'))!);
    expect(svg.match(/<path /g)).toHaveLength(2);
    expect(await picture.first().evaluate((i: HTMLImageElement) => i.naturalWidth)).toBeGreaterThan(1000);
    errors.expectNone();
  });

  test('kutu ile seçilip kırpılır', async ({ page }) => {
    await open(page);
    const square = (await objects(page).first().locator('path').first().boundingBox())!;
    await page.mouse.move(square.x - 15, square.y - 15);
    await page.mouse.down();
    await page.mouse.move(square.x + square.width + 15, square.y + square.height + 15, { steps: 4 });
    await page.mouse.up();
    await expect(page.locator('[data-picked]')).toHaveCount(1);
    await page.getByRole('button', { name: 'Seçime kırp' }).click();
    await expect.poll(async () => (await objects(page).first().locator('path').first().boundingBox())!.width).toBeGreaterThan(square.width * 1.3);
  });

  test('seçilen şekiller port olur, ok tuşları yönünü değiştirir', async ({ page }) => {
    const errors = trackErrors(page);
    await open(page);
    await objects(page).filter({ has: page.locator('path[d^="M350 200"]') }).locator('path').last().click({ force: true });
    const square = (await objects(page).first().locator('path').first().boundingBox())!;
    await page.keyboard.down('Shift');
    await page.mouse.click(square.x + 2, square.y + square.height / 2);
    await page.keyboard.up('Shift');
    await expect(page.locator('[data-picked]')).toHaveCount(2);
    await page.keyboard.press('p');
    const marks = page.locator('[data-port]');
    await expect(marks).toHaveCount(2);
    await page.screenshot({ path: process.env.SHOT || 'test-results/ports.png' });
    // the shapes stay picked, so one arrow turns both
    await page.keyboard.press('ArrowUp');
    await expect(page.locator('[data-port="top"]')).toHaveCount(2);
    await page.getByRole('button', { name: 'Sağa döndür' }).click();
    await expect(page.locator('[data-port="right"]')).toHaveCount(2);
    await page.getByRole('button', { name: 'Devam' }).click();
    const ports = page.locator('[data-port-marker]');
    await expect(ports).toHaveCount(2);
    await expect(ports.first()).toHaveAttribute('data-direction', 'right');
    await ports.first().hover();
    await page.keyboard.press('ArrowLeft');
    await expect(ports.first()).toHaveAttribute('data-direction', 'left');
    // with the form open the arrow turns the port and the form follows
    await ports.first().click();
    await page.keyboard.press('ArrowDown');
    await expect(ports.first()).toHaveAttribute('data-direction', 'bottom');
    await page.getByTestId('port-popover').getByRole('button', { name: 'Kaydet' }).click();
    await expect(ports.first()).toHaveAttribute('data-direction', 'bottom');
    errors.expectNone();
  });

  test('seçilen çizginin uzunluğundan ölçeklenir', async ({ page }) => {
    const errors = trackErrors(page);
    await open(page);
    // the square is 200 wide on a 600 wide page: 50 mm for it makes the page 150 mm
    const square = (await objects(page).first().locator('path').first().boundingBox())!;
    await page.mouse.click(square.x + 2, square.y + square.height / 2);
    await page.getByRole('button', { name: 'Çizgiyle ölçekle' }).click();
    await page.getByRole('spinbutton', { name: 'Uzunluk (mm)' }).fill('50');
    await page.getByRole('button', { name: 'Uygula', exact: true }).click();
    await expect(page.getByText('Görsel genişliği: 150.0 mm')).toBeVisible();
    errors.expectNone();
  });

  test('PDF\'den aynı anda birden fazla görünüm yapılır; portlar ortak, sayfada hepsi seçilir', async ({ page }) => {
    const errors = trackErrors(page);
    await open(page);
    const sheet = (await page.getByTestId('vector-pdf-editor').locator('svg.touch-none > rect').first().boundingBox())!;
    const at = (x: number, y: number) => ({ x: sheet.x + (x / 600) * sheet.width, y: sheet.y + (y / 400) * sheet.height });
    // the lines and NOTE on the right become one view, the square another
    await page.mouse.move(at(330, 40).x, at(330, 40).y);
    await page.mouse.down();
    await page.mouse.move(at(580, 330).x, at(580, 330).y, { steps: 4 });
    await page.mouse.up();
    await page.getByRole('button', { name: 'Port görünümü yap' }).click();
    const tabs = page.getByTestId('vector-pdf-editor');
    await tabs.getByRole('button', { name: 'Normal', exact: true }).click();
    const square = (await objects(page).first().locator('path').first().boundingBox())!;
    await page.mouse.click(square.x + 2, square.y + square.height / 2);
    await page.getByRole('button', { name: 'Başka görünüm yap' }).click();
    await expect(tabs.getByRole('button', { name: 'Görünüm 3', exact: true })).toBeVisible();
    await tabs.getByRole('button', { name: 'Normal', exact: true }).click();
    // a port on the square's view, and the second view is saved with it
    await tabs.getByRole('button', { name: 'Görünüm 3', exact: true }).click();
    await page.mouse.click(square.x + 2, square.y + square.height / 2);
    await page.keyboard.press('p');
    await page.getByRole('button', { name: 'Devam' }).click();
    const bar = page.getByTestId('port-view-bar');
    await expect(bar.getByRole('button', { name: /^(Normal|Port görünümü|Görünüm 3)$/ })).toHaveCount(3);
    await page.getByPlaceholder('Örn: Motor Sürücü').fill('Çok görünüm');
    await page.getByRole('button', { name: 'Kaydet', exact: true }).first().click();
    await page.getByText('Çok görünüm', { exact: true }).first().click();
    await expect(nodes(page)).toHaveCount(1);
    await nodes(page).first().click({ button: 'right' });
    await expect(page.locator('[data-testid^="context-add-view-"]')).toHaveCount(2);
    errors.expectNone();
  });

  test('bir bölge port görünümü olur, iki görünüm de kaydedilir', async ({ page }) => {
    const errors = trackErrors(page);
    await open(page);
    // everything right of the square: two lines and a word
    const sheet = (await page.getByTestId('vector-pdf-editor').locator('svg.touch-none > rect').first().boundingBox())!;
    const at = (x: number, y: number) => ({ x: sheet.x + (x / 600) * sheet.width, y: sheet.y + (y / 400) * sheet.height });
    await page.mouse.move(at(330, 40).x, at(330, 40).y);
    await page.mouse.down();
    await page.mouse.move(at(580, 330).x, at(580, 330).y, { steps: 4 });
    await page.mouse.up();
    await expect(page.locator('[data-picked]')).toHaveCount(2 + 'NOTE'.length);
    await page.getByRole('button', { name: 'Port görünümü yap' }).click();
    const tabs = page.getByTestId('vector-pdf-editor');
    await tabs.getByRole('button', { name: 'Port görünümü', exact: true }).click();
    await expect(objects(page)).toHaveCount(2 + 'NOTE'.length);
    // a port on the port picture
    const line = objects(page).filter({ has: page.locator('path[d^="M350 200"]') }).locator('path').last();
    await line.click({ force: true });
    await page.keyboard.press('p');
    await expect(page.locator('[data-port]')).toHaveCount(1);
    await tabs.getByRole('button', { name: 'Normal', exact: true }).click();
    await expect(objects(page)).toHaveCount(1 + 'PARTNAME'.length);
    await expect(page.locator('[data-port]')).toHaveCount(0);
    const square = (await objects(page).first().locator('path').first().boundingBox())!;
    await page.mouse.click(square.x + 2, square.y + square.height / 2);
    await page.keyboard.press('p');
    await expect(page.locator('[data-port]')).toHaveCount(1);
    await page.getByRole('button', { name: 'Devam' }).click();
    // port screen: both pictures, each with its own port
    await expect(page.getByTestId('port-view-bar')).toBeVisible();
    await expect(page.locator('[data-port-marker]')).toHaveCount(1);
    await page.getByTestId('port-view-bar').getByRole('button', { name: 'Port görünümü' }).click();
    await expect(page.locator('[data-port-marker]')).toHaveCount(1);
    await expect(page.locator('img[alt="Çalışma alanı"]')).toHaveAttribute('src', /^data:image\/svg\+xml/);
    // the main port is not on this view; it can be put here
    await page.getByTestId('port-view-bar').getByRole('button', { name: 'Port 1' }).click();
    const img = page.locator('img[alt="Çalışma alanı"]');
    const box = (await img.boundingBox())!;
    await page.mouse.click(box.x + box.width * 0.2, box.y + box.height * 0.3);
    await expect(page.locator('[data-port-marker]')).toHaveCount(2);
    // saved with both pictures
    await page.getByPlaceholder('Örn: Motor Sürücü').fill('Kamera');
    await page.getByRole('button', { name: 'Kaydet', exact: true }).first().click();
    await expect(page.getByText('Kamera', { exact: true }).first()).toBeVisible();
    errors.expectNone();
  });
});
