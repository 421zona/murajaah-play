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

async function buka(t, state = {}) {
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
    {
      activeSurahId: 'an-nas',
      mode: 'baca',
      progress: { 'an-nas': {} },
      pengenalanSelesai: true,
      ...state,
    },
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
  assert.equal(await page.locator('#btn-dengar').isVisible(), true, 'Dengar tersedia untuk surah Jelajah');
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


test('audio surah Jelajah: info ukuran, unduh per surah, lalu putar', async (t) => {
  const page = await buka(t);
  const mp3 = await readFile(join(ROOT, 'tests/fixtures/audio.mp3'));
  await page.route('https://everyayah.com/**', (r) =>
    r.fulfill({
      status: 200,
      contentType: 'audio/mpeg',
      body: mp3,
      headers: { 'access-control-allow-origin': '*' },
    })
  );
  await page.route('**/audio/qari/**/*.mp3', (r) =>
    r.fulfill({ status: 200, contentType: 'audio/mpeg', body: mp3 })
  );

  await page.click('#btn-jelajah');
  await page.locator('#jelajah-daftar .jelajah-surah').first().click();
  await page.waitForSelector('#jelajah-modal', { state: 'hidden' });

  // MP-26: Dengar langsung memutar ayat itu saja, tanpa modal unduhan.
  await page.click('#btn-dengar');
  await page.waitForFunction(() => {
    const audio = document.querySelector('#audio-ayah');
    return !audio.paused && audio.currentTime > 0;
  });
  assert.equal(await page.locator('#audio-modal').isVisible(), false, 'tanpa modal');
  await page.waitForSelector('#btn-unduh-audio:not([hidden])');
  assert.equal((await page.textContent('#btn-unduh-audio')).trim(), 'Unduh untuk offline (0,8 MB)');

  await page.click('#btn-unduh-audio');
  await page.waitForSelector('#audio-modal:not([hidden])');
  await page.waitForFunction(() =>
    document.querySelector('#btn-audio-utama').textContent.startsWith('Unduh surah')
  );
  assert.match(await page.textContent('#audio-modal-judul'), /^Audio Al-Fatihah$/);
  assert.match(await page.textContent('#audio-modal-desc'), /0,8 MB/);
  assert.equal(await page.locator('#btn-audio-online').isVisible(), true, 'surah 1–77 bisa diputar online');
  assert.match(await page.textContent('#btn-audio-utama'), /Unduh surah \(0,8 MB\)/);

  await page.click('#btn-audio-utama');
  await page.waitForFunction(() =>
    document.querySelector('#btn-audio-utama').textContent === 'Putar sekarang'
  );
  assert.match(await page.textContent('#audio-feedback'), /Siap diputar offline/);
  assert.equal(await page.locator('#btn-unduh-audio').isVisible(), false, 'tombol unduh hilang setelah surah terunduh');

  await page.click('#btn-audio-utama');
  await page.waitForFunction(() => {
    const audio = document.querySelector('#audio-ayah');
    return !audio.paused && audio.currentTime > 0;
  });
  assert.equal(await page.getAttribute('#audio-ayah', 'src'), 'audio/qari/001/001.mp3');
});

async function susunAyatPenuh(page, surahId, nomorAyat) {
  const potongan = await page.evaluate(async ([id, nomor]) => {
    const entri = (await (await fetch('./data/katalog.json')).json()).surah.find((s) => s.id === id);
    const data = await (await fetch(`./${entri.file}`)).json();
    const surah = data.surah.find((s) => s.id === id);
    return surah.ayat.find((a) => a.nomor === nomor).potongan.map((p) => p.arab);
  }, [surahId, nomorAyat]);
  for (const kata of potongan) {
    const opsi = page.locator('.option-word-btn:enabled');
    await page.waitForTimeout(450);
    await opsi.nth((await opsi.allTextContents()).indexOf(kata)).click();
  }
}

test('Beranda default Juz 30 dan Juz lain muncul setelah surah diunduh', async (t) => {
  const page = await buka(t);
  assert.equal(await page.locator('.juz-kartu').count(), 1);
  assert.equal(await page.getAttribute('.juz-kartu', 'data-juz'), '30');
  assert.match(await page.textContent('.juz-kartu'), /37 surah/);
  assert.equal(await page.locator('#juz-inline').isVisible(), false, 'daftar surah belum terbuka');
  assert.equal(await page.locator('#rak-buku').isVisible(), false, 'rak Juz 30 tersembunyi di Beranda');

  await page.click('.juz-kartu[data-juz="30"]');
  await page.waitForSelector('#juz-inline:not([hidden])');
  assert.equal(await page.evaluate(() => document.body.dataset.view), 'rak', 'tetap di Beranda');
  assert.equal(await page.locator('#rak-buku .buku').count(), 37);
  assert.match(await page.textContent('#juz-info'), /37 surah · 564 ayat/);
  assert.equal(await page.getAttribute('.juz-kartu[data-juz="30"]', 'aria-expanded'), 'true');

  await page.click('#btn-juz-kembali');
  assert.equal(await page.locator('#juz-inline').isVisible(), false);
  await page.click('#btn-jelajah');
  await page.waitForSelector('#jelajah-modal:not([hidden])');
  await page.locator('#jelajah-daftar .jelajah-surah').first().click();
  await page.waitForSelector('#jelajah-modal', { state: 'hidden' });
  assert.match(await page.textContent('#surah-title'), /Al-Fatihah/);
  await page.click('.btn-ke-rak');
  assert.deepEqual(
    await page.locator('.juz-kartu').evaluateAll((els) => els.map((el) => el.dataset.juz)),
    ['30', '1']
  );
  assert.match(await page.textContent('.juz-kartu[data-juz="1"]'), /1\/2 surah/);
});

test('Juz 1 memakai kartu buku dan memperlihatkan progres setelah dimainkan', async (t) => {
  const page = await buka(t, {
    mode: 'baca',
    progress: { 'al-fatihah': { 1: { status: 'hafal' } } },
    levelSelesai: ['al-fatihah:1'],
    surahDiunduh: ['al-fatihah'],
    presetAnak: 'mandiri',
  });
  await page.click('.juz-kartu[data-juz="1"]');
  await page.waitForSelector('#juz-inline:not([hidden])');
  assert.equal(await page.locator('#rak-buku .buku').count(), 2);
  assert.equal(
    await page.textContent('#rak-buku .buku[data-surah="al-fatihah"] .buku-jumlah'),
    '1/7'
  );
  assert.equal(
    await page.locator('#rak-buku .buku[data-surah="al-fatihah"] .buku-isi').count(),
    1
  );
  assert.equal(
    await page.textContent('#rak-buku .buku[data-surah="al-baqarah"] .buku-jumlah'),
    '1–141 · Unduh'
  );
});

test('Al-Fatihah selesai: tombol Selesai membuka pilihan lanjut atau Beranda', async (t) => {
  const page = await buka(t, {
    mode: 'susun',
    activeSurahId: 'al-fatihah',
    activeAyahIndex: 6,
    ayatTerakhir: { surahId: 'al-fatihah', nomor: 7, index: 6 },
    progress: {
      'al-fatihah': {
        1: { status: 'hafal' },
        2: { status: 'hafal' },
        3: { status: 'hafal' },
        4: { status: 'hafal' },
        5: { status: 'hafal' },
        6: { status: 'hafal' },
      },
    },
    levelSelesai: [1, 2, 3, 4, 5, 6].map((n) => `al-fatihah:${n}`),
    surahDiunduh: ['al-fatihah'],
    presetAnak: 'mandiri',
  });
  await page.click('.juz-kartu[data-juz="1"]');
  await page.waitForSelector('#juz-inline:not([hidden])');
  await page.waitForTimeout(450);
  await page.click('#rak-buku .buku[data-surah="al-fatihah"]');
  await page.waitForSelector('#btn-next-ayah', { state: 'visible' });
  for (let i = 0; i < 6; i += 1) await page.click('#btn-next-ayah');
  await susunAyatPenuh(page, 'al-fatihah', 7);
  await page.waitForFunction(
    () => document.querySelector('#btn-game-peek')?.textContent.trim() === 'Selesai'
  );
  await page.waitForTimeout(500);
  await page.click('#btn-game-peek');
  await page.waitForSelector('#celebration-modal:not([hidden])');
  assert.match(await page.textContent('#celebration-desc'), /Al-Fatihah/);
  assert.match(await page.textContent('#celebration-meta'), /Al-Baqarah/);
  assert.match(await page.textContent('#btn-celebration-close'), /Kembali ke Beranda/);

  await page.click('#btn-celebration-close');
  await page.waitForFunction(() => document.body.dataset.view === 'rak');
  assert.equal(await page.locator('.juz-kartu[data-juz="1"]').isVisible(), true);
});

test('Al-Fatihah selesai: lanjut membuka Al-Baqarah', async (t) => {
  const page = await buka(t, {
    mode: 'susun',
    activeSurahId: 'al-fatihah',
    activeAyahIndex: 6,
    ayatTerakhir: { surahId: 'al-fatihah', nomor: 7, index: 6 },
    progress: {
      'al-fatihah': {
        1: { status: 'hafal' },
        2: { status: 'hafal' },
        3: { status: 'hafal' },
        4: { status: 'hafal' },
        5: { status: 'hafal' },
        6: { status: 'hafal' },
      },
    },
    levelSelesai: [1, 2, 3, 4, 5, 6].map((n) => `al-fatihah:${n}`),
    surahDiunduh: ['al-fatihah'],
    presetAnak: 'mandiri',
  });
  await page.click('.juz-kartu[data-juz="1"]');
  await page.waitForSelector('#juz-inline:not([hidden])');
  await page.waitForTimeout(450);
  await page.click('#rak-buku .buku[data-surah="al-fatihah"]');
  await page.waitForSelector('#btn-next-ayah', { state: 'visible' });
  for (let i = 0; i < 6; i += 1) await page.click('#btn-next-ayah');
  await susunAyatPenuh(page, 'al-fatihah', 7);
  await page.waitForFunction(
    () => document.querySelector('#btn-game-peek')?.textContent.trim() === 'Selesai'
  );
  await page.waitForTimeout(500);
  await page.click('#btn-game-peek');
  await page.waitForSelector('#celebration-modal:not([hidden])');
  await page.click('#btn-celebration-next');
  await page.waitForFunction(() => /Al-Baqarah/.test(document.querySelector('#surah-title').textContent));
  assert.match(await page.textContent('#ayah-position'), /Ayat 1\/286/);
});
