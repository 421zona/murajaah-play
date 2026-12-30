// Tes MP-12: periksa jawaban Susun setelah semua kata dipilih (hanya preset Mandiri, bawaan mati).
// Jalankan: npm run test:ui (butuh Chrome; set CHROME_PATH bila perlu).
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
  '.json': 'application/json', '.svg': 'image/svg+xml', '.mp3': 'audio/mpeg',
};
const MANDIRI = { modeLengkap: true, arabicFont: 'mushaf', arabicSize: 'md', tajwidColors: true };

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

/** Buka aplikasi pada papan Susun An-Nas ayat 1 dengan state tertentu. */
async function bukaSusun(t, state = {}) {
  const context = await browser.newContext({ viewport: { width: 390, height: 780 } });
  const page = await context.newPage();
  page.setDefaultTimeout(10_000);
  const galat = [];
  page.on('pageerror', (e) => galat.push(e.message));
  t.after(async () => {
    await context.close();
    assert.deepEqual(galat, []);
  });
  await page.addInitScript(([k, s]) => {
    if (sessionStorage.getItem('__seeded__')) return;
    sessionStorage.setItem('__seeded__', '1');
    localStorage.setItem(k, JSON.stringify(s));
  }, [
    KEY,
    {
      activeSurahId: 'an-nas',
      mode: 'susun',
      pengenalanSelesai: true,
      ...(state.presetAnak === 'mandiri' ? MANDIRI : {}),
      ...state,
    },
  ]);
  await page.goto(url);
  await page.waitForSelector('#workspace:not([hidden])');
  await page.click('.juz-kartu[data-juz="30"]');
  await page.waitForSelector('#juz-inline:not([hidden])');
  await page.click('#btn-lanjut');
  await page.waitForSelector('#susun-stage:not([hidden])');
  return {
    page,
    simpanan: () => page.evaluate((k) => JSON.parse(localStorage.getItem(k)), KEY),
    langkah: () => page.textContent('#assembly-step'),
  };
}

const potonganAyat = (page, surahId = 'an-nas', index = 0) =>
  page.evaluate(async ([id, i]) => {
    const data = await (await fetch('./data/juz30-ramah-anak.json')).json();
    return data.surah.find((s) => s.id === id).ayat[i].potongan.map((p) => p.arab);
  }, [surahId, index]);

/** Ketuk satu kata di bank pilihan. */
async function ketukKata(page, arab) {
  const opsi = page.locator('.option-word-btn:enabled');
  await page.waitForTimeout(320);
  const teks = await opsi.allTextContents();
  const idx = teks.indexOf(arab);
  assert.ok(idx >= 0, `kata "${arab}" tidak ada di pilihan`);
  await opsi.nth(idx).click();
  await page.waitForTimeout(120);
}

/** Kata dari ayat lain (pengganti) yang belum dipakai. */
async function kataLain(page, potongan) {
  const teks = await page.locator('.option-word-btn:enabled').allTextContents();
  const lain = teks.find((t) => !potongan.includes(t));
  assert.ok(lain, 'perlu satu kata pengganti dari ayat lain');
  return lain;
}

test('MP-12: pengaturan bawaan mati, dan hanya tampil di preset Mandiri', async (t) => {
  const dampingi = await bukaSusun(t, { presetAnak: 'dampingi' });
  assert.equal(await dampingi.page.locator('#btn-game-periksa').isVisible(), false);
  assert.equal(await dampingi.page.locator('.placed-word-lepas').count(), 0, 'kata terpasang bukan tombol');
  await dampingi.page.click('.btn-icon-compact[data-view="daftar"]');
  assert.equal(await dampingi.page.locator('#setting-periksa-susun').isVisible(), false);
  assert.equal((await dampingi.simpanan()).periksaSusun, false);

  const mandiri = await bukaSusun(t, { presetAnak: 'mandiri' });
  assert.equal(await mandiri.page.locator('#btn-game-periksa').isVisible(), false);
  await mandiri.page.click('.btn-icon-compact[data-view="daftar"]');
  assert.equal(await mandiri.page.locator('#setting-periksa-susun').isVisible(), true);
  assert.equal(
    await mandiri.page.locator('.periksa-btn[aria-pressed="true"]').getAttribute('data-periksa'),
    'tidak',
    'bawaannya Mati'
  );
  assert.equal((await mandiri.simpanan()).periksaSusun, false);
  await mandiri.page.click('.periksa-btn[data-periksa="ya"]');
  assert.equal((await mandiri.simpanan()).periksaSusun, true);

  // Preset Dampingi selalu mematikan mode ini walau pengaturan lama menyala.
  const dampingiLama = await bukaSusun(t, { presetAnak: 'dampingi', periksaSusun: true });
  assert.equal((await dampingiLama.simpanan()).periksaSusun, false);
  await dampingiLama.page.click('.btn-icon-compact[data-view="daftar"]');
  assert.equal(await dampingiLama.page.locator('#setting-periksa-susun').isVisible(), false);
});

test('MP-12: semua kata benar — "Periksa" lalu ayat selesai tanpa salah', async (t) => {
  const a = await bukaSusun(t, { presetAnak: 'mandiri', periksaSusun: true });
  const potongan = await potonganAyat(a.page);

  for (const kata of potongan.slice(0, -1)) await ketukKata(a.page, kata);
  assert.equal(await a.page.locator('#btn-game-periksa').isVisible(), false, 'belum semua kata');
  assert.equal((await a.simpanan()).salahHariIni?.['an-nas:1'], undefined);

  await ketukKata(a.page, potongan.at(-1));
  assert.match((await a.page.textContent('#game-feedback-text')).trim(), /Ketuk "Periksa"/);
  assert.equal(await a.page.locator('#btn-game-periksa').isVisible(), true);
  assert.equal(await a.page.textContent('#lives-text'), '3/3');

  await a.page.click('#btn-game-periksa');
  await a.page.waitForFunction(() => !document.querySelector('.ayat-terbang'));
  assert.equal((await a.page.textContent('#game-feedback-text')).trim(), 'Selesai disusun, besok kita uji');
  const s = await a.simpanan();
  assert.equal(s.progress['an-nas']['1'].status, 'hafal');
  assert.deepEqual(s.levelSelesai, ['an-nas:1']);
  assert.equal(await a.page.textContent('#lives-text'), '3/3', 'tanpa kesalahan, nyawa utuh');
});

test('MP-12: satu kata salah ditandai, dilepas, diganti, lalu "Periksa" lagi', async (t) => {
  const a = await bukaSusun(t, { presetAnak: 'mandiri', periksaSusun: true });
  const potongan = await potonganAyat(a.page);
  const lain = await kataLain(a.page, potongan);

  await ketukKata(a.page, lain); // posisi 1 salah
  for (const kata of potongan.slice(1)) await ketukKata(a.page, kata);
  await a.page.click('#btn-game-periksa');
  await a.page.waitForTimeout(200);

  assert.equal(await a.page.textContent('#lives-text'), '2/3');
  assert.deepEqual(
    (await a.page.locator('.placed-word.is-salah').allTextContents()),
    [lain],
    'hanya kata yang salah ditandai'
  );
  assert.match(
    (await a.page.textContent('#game-feedback-text')).trim(),
    /1 kata belum tepat.*melepasnya/
  );
  assert.equal(await a.page.locator('#btn-game-periksa').isVisible(), false);
  assert.deepEqual(await a.simpanan().then((s) => s.salahHariIni['an-nas:1'].jumlah), 1);

  // Kata salah bisa diperbaiki: ketuk untuk melepas, pilih kata benar, periksa lagi.
  await a.page.locator('.placed-word.is-salah').click();
  await a.page.waitForTimeout(150);
  assert.equal(await a.page.locator('.placed-word').count(), potongan.length - 1);
  await ketukKata(a.page, potongan[0]);
  await a.page.click('#btn-game-periksa');
  await a.page.waitForFunction(() => !document.querySelector('.ayat-terbang'));

  assert.match(
    (await a.page.textContent('#game-feedback-text')).trim(),
    /sudah tercatat.*1 kesalahan.*ulang lagi/
  );
  assert.equal((await a.simpanan()).progress['an-nas']['1'].status, 'ulang');
  assert.equal(await a.page.locator('.placed-word.is-salah').count(), 0);
});

test('MP-12: kata bisa dilepas sebelum "Periksa"', async (t) => {
  const a = await bukaSusun(t, { presetAnak: 'mandiri', periksaSusun: true });
  const potongan = await potonganAyat(a.page);

  await ketukKata(a.page, potongan[0]);
  assert.equal((await a.langkah()).trim(), `1 / ${potongan.length} potongan`);
  assert.equal(await a.page.locator('.placed-word-lepas').count(), 1);

  await a.page.locator('.placed-word-lepas').first().click();
  await a.page.waitForTimeout(150);
  assert.equal((await a.langkah()).trim(), `0 / ${potongan.length} potongan`);
  assert.equal(await a.page.locator('#btn-game-periksa').isVisible(), false);
  assert.equal(await a.page.textContent('#lives-text'), '3/3', 'melepas kata tidak memakai nyawa');
  assert.equal(
    (await a.simpanan()).susunTertunda['an-nas:1'],
    undefined,
    'susunan kosong tidak disimpan'
  );

  // Setelah dilepas, kata yang sama bisa dipilih lagi dan ayat tetap bisa selesai.
  for (const kata of potongan) await ketukKata(a.page, kata);
  await a.page.click('#btn-game-periksa');
  await a.page.waitForFunction(() => !document.querySelector('.ayat-terbang'));
  assert.equal((await a.simpanan()).progress['an-nas']['1'].status, 'hafal');
});

test('MP-12: saat mati, ketukan salah langsung memotong nyawa seperti biasa', async (t) => {
  const a = await bukaSusun(t, { presetAnak: 'mandiri' });
  const potongan = await potonganAyat(a.page);
  const lain = await kataLain(a.page, potongan);
  await ketukKata(a.page, lain);
  assert.equal(await a.page.textContent('#lives-text'), '2/3');
  assert.equal(await a.page.locator('#btn-game-periksa').isVisible(), false);
});
