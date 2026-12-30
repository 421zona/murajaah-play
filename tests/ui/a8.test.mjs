// Tes A8: browser diminta menjaga progres (navigator.storage.persist())
// sekali saja setelah bintang mingguan pertama didapat — tanpa tampilan,
// pesan, atau galat; bila tidak didukung atau ditolak, aplikasi tetap normal.
// Jalankan: CHROME_PATH=<chromium> npm run test:ui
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

/**
 * Buka aplikasi dengan progres kosong (belum ada bintang) dan navigator.storage
 * yang diatur sesuai kasus: 'didukung' | 'tidak-didukung' | 'ditolak'.
 */
async function buka(t, kasus) {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await context.newPage();
  page.setDefaultTimeout(10_000);
  const galat = [];
  page.on('pageerror', (e) => galat.push(e.message));
  t.after(async () => {
    await context.close();
    assert.deepEqual(galat, [], 'tanpa galat di halaman');
  });
  await page.addInitScript(([k, s, jenis]) => {
    if (!sessionStorage.getItem('__seeded__')) {
      sessionStorage.setItem('__seeded__', '1');
      localStorage.setItem(k, JSON.stringify(s));
    }
    window.__persistCalls = 0;
    window.__persistDiizinkan = [];
    const tiruan = {};
    if (jenis !== 'tidak-didukung') {
      tiruan.persist = () => {
        window.__persistCalls += 1;
        if (jenis === 'ditolak') return Promise.reject(new Error('ditolak'));
        return Promise.resolve(true);
      };
    }
    Object.defineProperty(navigator, 'storage', { configurable: true, value: tiruan });
  }, [KEY, {
    pengenalanSelesai: true,
    mode: 'baca',
    activeSurahId: 'an-nas',
    presetAnak: 'mandiri',
    progress: {},
  }, kasus]);
  await page.goto(url);
  await page.waitForSelector('#workspace:not([hidden])');
  await page.click('.juz-kartu[data-juz="30"]');
  await page.waitForSelector('#juz-inline:not([hidden])');
  await page.click('#btn-lanjut');
  await page.waitForSelector('#btn-mark-hafal:visible');
  return {
    page,
    panggilan: () => page.evaluate(() => window.__persistCalls),
    bintangTerisi: async () => {
      const state = await page.evaluate((k) => JSON.parse(localStorage.getItem(k)), KEY);
      return (state.hariLatihan || []).length;
    },
  };
}

/** Tandai ayat pertama hafal: bintang mingguan pertama didapat. */
async function bintangPertama(a) {
  assert.equal(await a.panggilan(), 0, 'sebelum bintang pertama: 0 panggilan');
  assert.equal(await a.bintangTerisi(), 0, 'belum ada bintang');
  await a.page.click('#btn-mark-hafal');
  await a.page.waitForFunction(() => window.__persistCalls >= 1);
  assert.equal(await a.bintangTerisi(), 1, 'bintang hari ini terisi');
  assert.equal(await a.panggilan(), 1, 'sesudah bintang pertama: tepat 1 panggilan');
}

test('A8: didukung — persist() dipanggil tepat sekali setelah bintang pertama', async (t) => {
  const a = await buka(t, 'didukung');
  await bintangPertama(a);
  // Latihan berikutnya tidak memanggil lagi.
  await a.page.click('#btn-next-ayah');
  await a.page.click('#btn-mark-hafal');
  await a.page.waitForTimeout(300);
  assert.equal(await a.panggilan(), 1, 'tetap 1 panggilan');
  const state = await a.page.evaluate((k) => JSON.parse(localStorage.getItem(k)), KEY);
  assert.equal(state.progress['an-nas'][1].status, 'hafal', 'progres tetap tersimpan normal');
});

test('A8: tidak didukung — tanpa persist(), aplikasi tetap normal', async (t) => {
  const a = await buka(t, 'tidak-didukung');
  await a.page.click('#btn-mark-hafal');
  await a.page.waitForTimeout(300);
  assert.equal(await a.panggilan(), 0, 'tidak ada panggilan');
  assert.equal(await a.bintangTerisi(), 1, 'bintang tetap terisi');
  const state = await a.page.evaluate((k) => JSON.parse(localStorage.getItem(k)), KEY);
  assert.equal(state.progress['an-nas'][1].status, 'hafal', 'progres tetap tersimpan normal');
});

test('A8: ditolak — janji persist() yang menolak tidak mengganggu aplikasi', async (t) => {
  const a = await buka(t, 'ditolak');
  await bintangPertama(a);
  await a.page.click('#btn-next-ayah');
  await a.page.click('#btn-mark-hafal');
  await a.page.waitForTimeout(300);
  assert.equal(await a.panggilan(), 1, 'tetap 1 panggilan');
  const state = await a.page.evaluate((k) => JSON.parse(localStorage.getItem(k)), KEY);
  assert.equal(state.progress['an-nas'][1].status, 'hafal', 'progres tetap tersimpan normal');
});
