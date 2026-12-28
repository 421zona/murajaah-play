// Service worker didaftarkan setelah Beranda tampil, dan muat ulang tanpa jaringan
// setelah kunjungan pertama tetap membuka Beranda.
// Jalankan: npm run test:ui (butuh Chrome; CHROME_PATH bila perlu).
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
// Bukan localhost: aplikasi mematikan service worker di localhost/127.0.0.1 (pratinjau pengembang).
const HOST = 'murajaah.test';
const MIME = {
  '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css',
  '.json': 'application/json', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.woff2': 'font/woff2', '.ttf': 'font/ttf',
  '.mp3': 'audio/mpeg',
};
const JUMLAH_PRECACHE = 33;

let server, browser, url, mati = false;

before(async () => {
  server = createServer(async (req, res) => {
    if (mati) { req.socket.destroy(); return; }
    const p = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname));
    try {
      const body = await readFile(join(ROOT, p === '/' ? 'index.html' : p));
      res.writeHead(200, { 'content-type': MIME[extname(p) || '.html'] || 'application/octet-stream' });
      res.end(body);
    } catch {
      res.writeHead(404).end();
    }
  });
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
  url = `http://${HOST}:${server.address().port}/`;
  const path = process.env.CHROME_PATH;
  browser = await chromium.launch({
    ...(path ? { executablePath: path } : { channel: 'chrome' }),
    args: [
      `--host-resolver-rules=MAP ${HOST} 127.0.0.1, MAP gc.zgo.at ~NOTFOUND, MAP *.goatcounter.com ~NOTFOUND, MAP goatcounter.com ~NOTFOUND, MAP script.google.com ~NOTFOUND`,
      // HTTP di host selain localhost hanya memakai service worker bila ditandai aman.
      `--unsafely-treat-insecure-origin-as-secure=${url.replace(/\/$/, '')}`,
    ],
  });
});

after(async () => {
  await browser?.close();
  server.close();
  server.closeAllConnections?.();
});

async function buka(t) {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, locale: 'id-ID',
  });
  const page = await context.newPage();
  const galat = [];
  page.on('pageerror', (e) => galat.push(e.message));
  t.after(async () => { await context.close(); assert.deepEqual(galat, []); });
  await page.addInitScript(() => {
    window.__swDaftar = null;
    if (!navigator.serviceWorker?.register) return;
    const asli = navigator.serviceWorker.register.bind(navigator.serviceWorker);
    navigator.serviceWorker.register = (...a) => {
      const ws = document.querySelector('#workspace:not([hidden])');
      const kartu = document.querySelectorAll('#home-juz-daftar .juz-kartu').length;
      window.__swDaftar = { berandaTampil: Boolean(ws && kartu > 0), saat: performance.now() };
      return asli(...a);
    };
  });
  return { context, page };
}

async function tungguCache(page) {
  await page.waitForFunction(async (n) => {
    const keys = await caches.keys();
    const shell = keys.find((k) => k.startsWith('hafalan-juz30-cache-v'));
    if (!shell) return false;
    return (await (await caches.open(shell)).keys()).length >= n;
  }, JUMLAH_PRECACHE, { timeout: 20000 });
}

test('service worker baru didaftarkan setelah Beranda tampil', async (t) => {
  const { page } = await buka(t);
  await page.goto(url);
  await page.waitForFunction(() => window.__swDaftar, null, { timeout: 15000 });
  const daftar = await page.evaluate(() => window.__swDaftar);
  assert.equal(daftar.berandaTampil, true, 'service worker harus menunggu Beranda tampil');
  await page.waitForFunction(() => navigator.serviceWorker.controller, null, { timeout: 15000 });
  await tungguCache(page);
});

test('muat ulang tanpa jaringan setelah kunjungan pertama tetap membuka Beranda', async (t) => {
  const { page } = await buka(t);
  await page.goto(url);
  await page.waitForSelector('#workspace:not([hidden])');
  await page.waitForFunction(() => navigator.serviceWorker.controller, null, { timeout: 15000 });
  await tungguCache(page);
  // Putuskan jaringan sungguhan: server berhenti melayani, bukan mode luring browser.
  mati = true;
  server.closeAllConnections?.();
  t.after(() => { mati = false; });
  await page.reload();
  await page.waitForSelector('#workspace:not([hidden])', { timeout: 10000 });
  const kartu = await page.locator('#home-juz-daftar .juz-kartu').count();
  assert.ok(kartu >= 1, 'Beranda harus tetap menampilkan kartu Juz');
});
