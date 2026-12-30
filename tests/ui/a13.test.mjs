// Tes UI A13 (MP-14): rekam suara sendiri lalu dengar bergantian dengan qari.
// Tanpa penilaian benar-salah; rekaman di memori, maks 60 detik, hilang saat
// pindah ayat; izin mikrofon hanya saat tombol Rekam; 0 permintaan jaringan baru.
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
  browser = await chromium.launch({
    ...(path ? { executablePath: path } : { channel: 'chrome' }),
    args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'],
  });
});

after(async () => {
  await browser?.close();
  server?.close();
});

/** Buka An-Nas ayat 1 mode Baca, catat permintaan jaringan sesudah muat. */
async function buka(t, { muka = null } = {}) {
  const context = await browser.newContext({ viewport: { width: 360, height: 780 } });
  const page = await context.newPage();
  page.setDefaultTimeout(10_000);
  const galat = [];
  page.on('pageerror', (e) => galat.push(e.message));
  t.after(async () => {
    await context.close();
    assert.deepEqual(galat, []);
  });
  // 0 permintaan jaringan baru: semua yang diminta harus ke origin sendiri.
  await page.route('**/*', (route) => {
    const alamat = route.request().url();
    if (!alamat.startsWith(url)) return route.abort();
    return route.continue();
  });
  if (muka) await page.addInitScript(muka);
  await page.addInitScript(([k]) => {
    if (sessionStorage.getItem('__seeded__')) return;
    sessionStorage.setItem('__seeded__', '1');
    localStorage.setItem(k, JSON.stringify({
      activeSurahId: 'an-nas', mode: 'baca', pengenalanSelesai: true, presetAnak: 'dampingi',
      surahDiunduh: ['an-nas'],
    }));
  }, [KEY]);
  await page.goto(url);
  await page.waitForSelector('#workspace:not([hidden])');
  await page.click('.juz-kartu[data-juz="30"]');
  await page.waitForSelector('#juz-inline:not([hidden])');
  await page.click('#btn-lanjut');
  await page.waitForSelector('#dengar:not([hidden])');
  return page;
}

/** Hitung start() AudioBufferSourceNode (bukti putar lewat Web Audio). */
const hitungPutar = (page) =>
  page.evaluate(() => {
    window.__putar = window.__putar || 0;
    if (!window.__pasangPutar) {
      window.__pasangPutar = true;
      const asli = AudioBufferSourceNode.prototype.start;
      AudioBufferSourceNode.prototype.start = function (...a) {
        window.__putar += 1;
        return asli.apply(this, a);
      };
    }
    return window.__putar;
  });

async function rekamSampaiSiap(page) {
  await page.click('#btn-rekam');
  await page.waitForFunction(() => document.querySelector('#btn-rekam').textContent === 'Berhenti');
  await page.waitForTimeout(450);
  await page.click('#btn-rekam');
  await page.waitForSelector('#btn-dengar-rekaman:not([hidden])');
}

test('A13: rekam, putar sendiri, lalu qari menyusul (bergantian), 0 jaringan baru', async (t) => {
  const page = await buka(t);
  await hitungPutar(page);
  const sebelum = await page.evaluate(() => performance.getEntriesByType('resource').length);
  await rekamSampaiSiap(page);
  assert.match(await page.textContent('#rekam-status'), /Rekaman siap \(\d+([.,]\d)? dtk\)/);
  assert.equal(await page.evaluate(() => window.__putar), 0, 'belum diputar');
  assert.equal(await page.isVisible('#btn-rekam'), true, 'tombol Rekam terlihat di 360 px');

  // Putar bergantian: suara sendiri dulu, lalu qari (elemen audio qari terisi).
  await page.route('**/*.mp3', (r) => r.fulfill({ status: 200, contentType: 'audio/mpeg', body: Buffer.alloc(0) }));
  await page.click('#btn-dengar-rekaman');
  await page.waitForFunction(() => window.__putar >= 1, null, { timeout: 5000 });
  // Rekaman ±0,45 dtk: setelah selesai, tombol qari berubah memutar.
  await page.waitForFunction(
    () => document.querySelector('#audio-ayah').getAttribute('src')?.includes('mp3'),
    null,
    { timeout: 6000 }
  );
  assert.match(await page.getAttribute('#audio-ayah', 'src'), /mp3$/);
  // 0 permintaan jaringan baru: selain berkas shell sendiri, hanya qari (sudah ada)
  // dan statistik GoatCounter (sudah ada). Tidak ada alamat baru dari fitur rekam.
  const sesudah = await page.evaluate(() => performance.getEntriesByType('resource').map((e) => e.name));
  const asing = sesudah.filter((n) => !n.startsWith(url));
  assert.deepEqual(
    asing.filter((n) => !/gc\.zgo\.at|everyayah\.com/.test(n)),
    [],
    `permintaan asing: ${asing}`
  );
  assert.ok(sebelum >= 1, 'shell termuat dari origin sendiri');
});

test('A13: pindah ayat membuang rekaman dari memori', async (t) => {
  const page = await buka(t);
  await rekamSampaiSiap(page);
  await page.click('#btn-next-ayah');
  await page.waitForFunction(() => document.querySelector('#btn-dengar-rekaman').hidden === true);
  assert.equal(await page.textContent('#rekam-status'), '');
  assert.equal(await page.locator('#audio-ayah').getAttribute('src'), null);
});

test('A13: izin mikrofon ditolak — pesan jelas, tidak ada rekaman', async (t) => {
  let panggilan = 0;
  const page = await buka(t, {
    muka: () => {
      window.__minta = 0;
      if (navigator.mediaDevices) {
        navigator.mediaDevices.getUserMedia = () => {
          window.__minta += 1;
          return Promise.reject(new DOMException('denied', 'NotAllowedError'));
        };
      }
    },
  });
  // Izin tidak diminta saat halaman dibuka.
  assert.equal(await page.evaluate(() => window.__minta), 0);
  await page.click('#btn-rekam');
  await page.waitForFunction(() => document.querySelector('#rekam-status').textContent.length > 0);
  assert.equal(await page.evaluate(() => window.__minta), 1, 'diminta sekali, saat Rekam ditekan');
  assert.match(await page.textContent('#rekam-status'), /Izin mikrofon ditolak/);
  assert.equal(await page.isVisible('#btn-dengar-rekaman'), false);
  assert.equal(await page.textContent('#btn-rekam'), 'Rekam');
  panggilan += 1;
  assert.equal(panggilan, 1);
});

test('A13: perangkat tanpa mikrofon — pesan jelas', async (t) => {
  const page = await buka(t, {
    muka: () => {
      if (navigator.mediaDevices) {
        navigator.mediaDevices.getUserMedia = () =>
          Promise.reject(new DOMException('no device', 'NotFoundError'));
      }
    },
  });
  await page.click('#btn-rekam');
  await page.waitForFunction(() => document.querySelector('#rekam-status').textContent.length > 0);
  assert.match(await page.textContent('#rekam-status'), /belum punya mikrofon/);
  assert.equal(await page.isVisible('#btn-dengar-rekaman'), false);
});
