// Tes alur sesi muraja'ah di browser sungguhan. Jalankan: npm ci && npm run test:ui
// Memakai Chrome yang terpasang; CHROME_PATH bisa menunjuk browser lain.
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
};
const LAMA = { status: 'hafal', tingkat: 0, terakhir: '2020-01-01' };
const ULANG = { status: 'ulang' };

let server, browser, url;

before(async () => {
  server = createServer(async (req, res) => {
    const path = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname));
    try {
      const body = await readFile(join(ROOT, path === '/' ? 'index.html' : path));
      res.writeHead(200, { 'content-type': MIME[extname(path) || '.html'] || 'application/octet-stream' });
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

/** Buka aplikasi seukuran HP dengan progres An-Nas tertentu; gagal bila ada galat di halaman. */
async function buka(t, anNas, state = {}) {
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
    KEY, { activeSurahId: 'an-nas', mode: 'baca', progress: { 'an-nas': anNas }, ...state },
  ]);
  await page.goto(url);
  await page.waitForSelector('#workspace:not([hidden])');
  return {
    page,
    tampil: (s) => page.locator(s).isVisible(),
    mulai: () => page.click('#btn-mulai-murajaah'),
    jawab: async (...jawaban) => {
      for (const j of jawaban) {
        await page.click('#btn-sesi-lihat');
        await page.click(`#btn-sesi-${j}`);
      }
    },
    kartu: async () =>
      (await page.locator('#kartu-murajaah').isVisible())
        ? page.textContent('#kartu-murajaah-jumlah')
        : null,
    simpanan: () => page.evaluate((k) => JSON.parse(localStorage.getItem(k)), KEY),
  };
}

test('kartu mengikuti perubahan status tanpa menggeser tombol', async (t) => {
  const a = await buka(t, {});
  assert.equal(await a.kartu(), null);
  const tombol = a.page.locator('#btn-mark-ulang');
  await tombol.scrollIntoViewIfNeeded();
  const sebelum = (await tombol.boundingBox()).y;
  await tombol.click();
  assert.equal(await a.kartu(), '1 ayat menunggu diulang');
  assert.ok(Math.abs((await tombol.boundingBox()).y - sebelum) < 3, 'tombol bergeser');
  await a.page.click('#btn-mark-hafal');
  assert.equal(await a.kartu(), null);
});

test('sesi menyimpan jawaban dan mode semula', async (t) => {
  const a = await buka(t, { 1: LAMA, 2: ULANG });
  await a.mulai();
  assert.equal((await a.simpanan()).mode, 'baca', 'mode uji sementara tidak boleh tersimpan');
  await a.jawab('ingat', 'lupa'); // ayat 2 (lupa) didahulukan, lalu ayat 1
  assert.equal(await a.kartu(), 'Selesai! 1 dari 2 ayat diingat. 1 ayat menunggu diulang');
  const s = await a.simpanan();
  assert.equal(s.progress['an-nas'][2].status, 'hafal');
  assert.equal(s.progress['an-nas'][1].status, 'ulang');
  assert.deepEqual(s.levelSelesai, ['an-nas:2']);
  assert.equal(s.mode, 'baca');
});

test('mode fokus menutup kontrol lain dan pintasan papan ketik', async (t) => {
  const a = await buka(t, { 1: ULANG, 2: ULANG });
  await a.mulai();
  for (const s of ['.topbar', '.mode-bar', '.assessment-row', '.nav-controls', '#side-panel']) {
    assert.equal(await a.tampil(s), false, `${s} masih terlihat`);
  }
  await a.page.keyboard.press('ArrowRight');
  await a.page.keyboard.press('ArrowLeft');
  assert.equal(await a.page.textContent('#bar-sesi-info'), "Muraja'ah 1 dari 2");
  await a.page.click('#btn-sesi-keluar');
  assert.equal(await a.tampil('#bar-sesi'), false);
  assert.equal(await a.kartu(), '2 ayat menunggu diulang');
});

test('mode Uji menutup ayat lagi setelah Keluar maupun Selesai', async (t) => {
  for (const cara of ['keluar', 'selesai']) {
    const a = await buka(t, { 1: ULANG }, { mode: 'uji' });
    await a.mulai();
    if (cara === 'selesai') await a.jawab('ingat');
    else {
      await a.page.click('#btn-sesi-lihat');
      await a.page.click('#btn-sesi-keluar');
    }
    assert.equal(await a.tampil('#uji-cover'), true, cara);
  }
});

test('ucapan surah selesai hanya bila semua ayat hafal di akhir sesi', async (t) => {
  const ayat = { 1: LAMA, 2: LAMA, 3: LAMA, 4: LAMA, 5: LAMA, 6: ULANG };
  const gagal = await buka(t, ayat);
  await gagal.mulai();
  await gagal.jawab('ingat', 'lupa', 'lupa', 'lupa', 'lupa', 'lupa');
  assert.equal(await gagal.tampil('#celebration-modal'), false);

  const tuntas = await buka(t, ayat);
  await tuntas.mulai();
  await tuntas.jawab('ingat', 'ingat', 'ingat', 'ingat', 'ingat', 'ingat');
  assert.equal(await tuntas.tampil('#celebration-modal'), true);
});

test('ringkasan sesi lama hilang setelah impor dan setelah reset', async (t) => {
  const impor = await buka(t, { 1: ULANG });
  await impor.mulai();
  await impor.jawab('ingat');
  assert.match(await impor.kartu(), /^Selesai!/);
  await impor.page.setInputFiles('#input-import-progress', {
    name: 'cadangan.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify({ progres: { 'an-nas': { 2: ULANG } } })),
  });
  await impor.page.waitForFunction(
    () => document.querySelector('#kartu-murajaah-jumlah').textContent === '1 ayat menunggu diulang'
  );

  const reset = await buka(t, { 1: ULANG });
  await reset.mulai();
  await reset.jawab('ingat');
  await reset.page.click('.nav-link[data-view="daftar"]');
  await reset.page.click('#btn-reset-progress');
  await reset.page.click('#btn-reset-confirm');
  await reset.page.click('.nav-link[data-view="latihan"]');
  assert.equal(await reset.kartu(), null);
});
