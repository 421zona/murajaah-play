// Tes alur Jelajah 30 Juz: katalog 114 surah, buka surah 1 dari Juz 1,
// lalu buka surah yang dimulai di tengah juz. Jalankan: npm run test:ui
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const KEY = 'hafalan_juz30_state_v2';
const MIME = {
  '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css',
  '.json': 'application/json', '.svg': 'image/svg+xml',
  '.mp3': 'audio/mpeg',
};

let server, browser, url;

before(async () => {
  server = createServer(async (req, res) => {
    const pathname = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname));
    try {
      const body = await readFile(join(ROOT, pathname === '/' ? 'index.html' : pathname));
      res.writeHead(200, { 'content-type': MIME[extname(pathname) || '.html'] || 'application/octet-stream' });
      res.end(body);
    } catch {
      res.writeHead(404).end();
    }
  });
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
  url = `http://127.0.0.1:${server.address().port}/`;
  const path = process.env.CHROME_PATH;
  browser = await chromium.launch(path ? { executablePath: path } : { channel: 'chrome' });
});

after(async () => {
  await browser?.close();
  server?.close();
});

async function buka(t) {
  const context = await browser.newContext({ viewport: { width: 390, height: 780 } });
  const page = await context.newPage();
  page.setDefaultTimeout(10_000);
  const galat = [];
  page.on('pageerror', (e) => galat.push(e.message));
  t.after(async () => {
    await context.close();
    assert.deepEqual(galat, []);
  });
  await page.addInitScript(([k, s]) => localStorage.setItem(k, JSON.stringify(s)), [
    KEY,
    { activeSurahId: 'an-nas', mode: 'baca', progress: { 'an-nas': {} }, pengenalanSelesai: true },
  ]);
  await page.goto(url);
  await page.waitForSelector('#workspace:not([hidden])');
  return page;
}

test('Jelajah 30 Juz: pilih juz, buka Al-Fatihah, dan kembali dari latihan', async (t) => {
  const page = await buka(t);
  await page.click('#btn-jelajah');
  await page.waitForSelector('#jelajah-modal:not([hidden])');
  assert.equal(await page.locator('#jelajah-juz option').count(), 30);

  const daftarJuz1 = await page.locator('#jelajah-daftar .jelajah-surah').count();
  assert.ok(daftarJuz1 >= 2, 'Juz 1 minimal Al-Fatihah dan Al-Baqarah');

  await page.locator('#jelajah-daftar .jelajah-surah').first().click();
  await page.waitForSelector('#jelajah-modal', { state: 'hidden' });
  await page.waitForSelector('#surah-title');
  assert.match(await page.locator('#surah-title').textContent(), /Al-Fatihah/);
  assert.match(await page.locator('#surah-meta').textContent(), /7 Ayat/);
  assert.equal(await page.locator('#btn-dengar').isVisible(), false, 'Al-Fatihah tidak punya audio pilot');
  assert.equal(await page.locator('#halaman-bintang').isVisible(), false, 'bintang hanya Juz 30');
});

test('Jelajah 30 Juz: surah yang mulai di tengah juz dibuka pada ayat yang benar', async (t) => {
  const page = await buka(t);
  await page.click('#btn-jelajah');
  await page.waitForSelector('#jelajah-modal:not([hidden])');
  await page.selectOption('#jelajah-juz', '2');
  const item = page.locator('#jelajah-daftar .jelajah-surah').first();
  assert.match(await item.textContent(), /Al-Baqarah/);
  assert.match(await item.textContent(), /ayat 142–252/);
  await item.click();
  await page.waitForSelector('#jelajah-modal', { state: 'hidden' });
  assert.match(await page.locator('#surah-title').textContent(), /Al-Baqarah/);
  assert.match(await page.locator('#ayah-position').textContent(), /Ayat 142\/286/);
});
