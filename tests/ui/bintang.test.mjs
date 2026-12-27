// Tes UI MP-27 (bintang mingguan): latihan luar Juz 30 menyalakan bintang dan
// hitungan hari berturut-turut tampil di bawah deretan bintang.
// Jalankan: npm ci && CHROME_PATH=<chromium> npm run test:ui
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
  '.mp3': 'audio/mpeg', '.ttf': 'font/ttf', '.woff2': 'font/woff2',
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

const tgl = (mundur) => {
  const d = new Date();
  d.setDate(d.getDate() - mundur);
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
};

async function buka(t, state = {}) {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await context.newPage();
  page.setDefaultTimeout(10_000);
  const galat = [];
  page.on('pageerror', (e) => galat.push(e.message));
  t.after(async () => {
    await context.close();
    assert.deepEqual(galat, []);
  });
  await page.addInitScript(([k, s]) => {
    localStorage.setItem(k, JSON.stringify({ pengenalanSelesai: true, ...s }));
  }, [KEY, state]);
  await page.goto(url);
  await page.waitForSelector('#workspace:not([hidden])');
  await page.waitForSelector('#bintang-minggu li');
  return { page, context };
}

test('MP-27: latihan Al-Fatihah menyalakan bintang hari ini', async (t) => {
  const { page } = await buka(t, {
    presetAnak: 'mandiri',
    progress: { 'al-fatihah': { 1: { status: 'hafal', repeats: 0, tingkat: 0, terakhir: tgl(0) } } },
  });
  const terisi = await page.locator('#bintang-minggu li.is-terisi').count();
  assert.equal(terisi, 1);
  const terakhir = page.locator('#bintang-minggu li').last();
  assert.equal(await terakhir.evaluate((el) => el.classList.contains('is-terisi')), true);
});

test('MP-27: SENIN dan SELASA sama-sama menyala walau ayat diulang; tulisan beruntun', async (t) => {
  const { page } = await buka(t, {
    presetAnak: 'mandiri',
    hariLatihan: [tgl(2), tgl(1), tgl(0)],
    progress: { 'an-nas': { 1: { status: 'ulang', repeats: 0, tingkat: 0, terakhir: tgl(0) } } },
  });
  assert.equal(await page.locator('#bintang-minggu li.is-terisi').count(), 3);
  const teks = await page.locator('#bintang-beruntun').textContent();
  assert.equal(teks.trim(), '3 hari berturut-turut');
  assert.equal(await page.locator('#bintang-beruntun').isVisible(), true);
});

test('MP-27: hari terputus tidak menampilkan tulisan apa pun', async (t) => {
  const { page } = await buka(t, {
    presetAnak: 'mandiri',
    hariLatihan: [tgl(4), tgl(3)],
    progress: { 'an-nas': { 1: { status: 'hafal', repeats: 0, tingkat: 0, terakhir: tgl(3) } } },
  });
  assert.equal(await page.locator('#bintang-beruntun').isVisible(), false);
  assert.equal((await page.locator('#bintang-beruntun').textContent()).trim(), '');
});
