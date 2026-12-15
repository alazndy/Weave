// Two real Electron apps on this computer: one hosts, one joins with the code; what one draws shows on the other.
import { _electron as electron } from '@playwright/test';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

const launch = () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'weave-collab-'));
  return electron.launch({
    executablePath: process.env.WEAVE_BIN || undefined,
    args: process.env.WEAVE_BIN ? ['--no-sandbox', `--user-data-dir=${dir}`] : ['.', '--no-sandbox', `--user-data-dir=${dir}`], cwd: process.cwd(),
    env: { ...process.env, NODE_ENV: 'production', HOME: dir, CFFIXED_USER_HOME: dir },
  });
};
const nodes = p => p.locator('[data-instance-id]');
const palette = async p => {
  if (!(await p.getByTestId('shape-palette').isVisible())) await p.getByRole('button', { name: 'Kütüphane', exact: true }).first().click();
  return p.getByTestId('shape-palette').getByRole('button');
};
const addShape = async (p, i = 0) => (await palette(p)).nth(i).click();

let a, b;
try {
  a = await launch(); b = await launch();
  const host = await a.firstWindow(), guest = await b.firstWindow();
  for (const p of [host, guest]) await p.getByRole('button', { name: 'Yeni Proje' }).click();

  await addShape(host);
  await nodes(host).first().waitFor();

  await host.getByTestId('collab-open').click();
  await host.getByRole('textbox', { name: 'Adınız' }).fill('Ayşe');
  await host.getByRole('button', { name: 'Oturumu başlat' }).click();
  const code = (await host.getByTestId('collab-code').textContent()).trim();
  const address = ((await host.getByTestId('collab-address').locator('span').first().textContent()) || '').match(/\d+\.\d+\.\d+\.\d+:\d+/)?.[0];
  console.log('code', code.length, 'address', !!address);
  if (!address) throw new Error('no address shown (no network?)');

  // a wrong code is refused
  await guest.getByTestId('collab-open').click();
  await guest.getByRole('textbox', { name: 'Adınız' }).fill('Mehmet');
  await guest.getByRole('textbox', { name: 'Adres' }).fill(address);
  await guest.getByRole('textbox', { name: 'Kod' }).fill(code === '000000' ? '111111' : '000000');
  await guest.getByRole('button', { name: 'Katıl', exact: true }).click();
  await guest.getByRole('alert').waitFor();
  console.log('alert:', await guest.getByRole('alert').textContent(), address);
  await guest.getByText('Kod yanlış.').waitFor();

  await guest.getByRole('textbox', { name: 'Kod' }).fill(code);
  await guest.getByRole('button', { name: 'Katıl', exact: true }).click();
  await nodes(guest).first().waitFor({ timeout: 20000 });
  console.log('guest got the host project:', await nodes(guest).count());

  // host draws another shape; guest draws one too
  await host.mouse.click(5, 5);
  await addShape(host, 1);
  await addShape(guest, 2);
  const want = async (p, n) => { for (let i = 0; i < 50 && (await nodes(p).count()) !== n; i++) await p.waitForTimeout(100); return nodes(p).count(); };
  const [h, g] = [await want(host, 3), await want(guest, 3)];
  console.log('shapes: host', h, 'guest', g);
  if (h !== 3 || g !== 3) throw new Error('shapes did not converge');

  // host ends: guest is told and keeps its copy
  await host.getByTestId('collab-open').click();
  await host.getByRole('button', { name: 'Oturumu bitir' }).click();
  await guest.getByTestId('collab-open').click();
  await guest.getByText('Bağlantı koptu.').waitFor({ timeout: 10000 });
  if ((await nodes(guest).count()) !== 3) throw new Error('guest lost its copy');
  console.log('collab desktop ok');
} finally {
  await a?.close().catch(() => {}); await b?.close().catch(() => {});
}
