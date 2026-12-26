// Tes UI MP-24 (bagikan aplikasi) di browser sungguhan.
// Menu berbagi dan papan klip dipalsukan lewat addInitScript; tidak ada yang
// mengirim data ke luar.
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
const TEKS_BAGIKAN = [
  'Yuk jaga hafalan bareng Murajaah-play',
  'Susun ayat sambil main, dengar qari, dan ulang hafalan sesuai jadwal. Gratis, tanpa iklan.',
  'https://421zona.github.io/murajaah-play/',
].join('\n');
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

/** Buka aplikasi lalu Pengaturan; semai state sekali per tab. */
async function buka(t, { viewport = { width: 360, height: 780 }, state = {}, init } = {}) {
  const context = await browser.newContext({ viewport });
  const page = await context.newPage();
  page.setDefaultTimeout(10_000);
  const galat = [];
  page.on('pageerror', (e) => galat.push(e.message));
  t.after(async () => {
    await context.close();
    assert.deepEqual(galat, []);
  });
  if (init) await page.addInitScript(init);
  await page.addInitScript(([k, s]) => {
    if (sessionStorage.getItem('__seeded__')) return;
    sessionStorage.setItem('__seeded__', '1');
    localStorage.setItem(k, JSON.stringify({
      activeSurahId: 'an-nas',
      mode: 'baca',
      progress: { 'an-nas': {} },
      pengenalanSelesai: true,
      ...s,
    }));
  }, [KEY, state]);
  await page.goto(url);
  await page.waitForSelector('#workspace:not([hidden])');
  await page.click('button[data-view="daftar"]');
  await page.waitForFunction(() => document.body.dataset.view === 'daftar');
  return { page, context };
}

test('MP-24: tombol Bagikan ke teman ada di Pengaturan dan memanggil share dengan teks benar', async (t) => {
  const { page } = await buka(t, {
    init: () => {
      window.__dibagikan = [];
      Object.defineProperty(navigator, 'share', {
        configurable: true,
        value: async (data) => { window.__dibagikan.push(data); },
      });
    },
  });
  assert.equal((await page.textContent('#btn-bagikan')).trim(), 'Bagikan ke teman');
  assert.equal(await page.isVisible('#btn-bagikan'), true);

  await page.click('#btn-bagikan');
  await page.waitForFunction(() => window.__dibagikan.length === 1);
  const data = await page.evaluate(() => window.__dibagikan[0]);
  assert.equal(data.text, TEKS_BAGIKAN);
  assert.equal((data.text.match(/https:\/\//g) || []).length, 1, 'tautan tidak dobel');
  assert.equal((data.text.match(/421zona\.github\.io/g) || []).length, 1);
  assert.equal(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u.test(data.text), false, 'teks tanpa emoji');
  assert.equal(await page.isVisible('#bagikan-status'), false, 'tanpa pesan saat berhasil');
});

test('MP-24: membatalkan menu berbagi tidak memunculkan pesan gagal', async (t) => {
  const { page } = await buka(t, {
    init: () => {
      window.__share = 0;
      Object.defineProperty(navigator, 'share', {
        configurable: true,
        value: async () => {
          window.__share += 1;
          const err = new Error('Dibatalkan pengguna');
          err.name = 'AbortError';
          throw err;
        },
      });
      window.__disalin = [];
      Object.defineProperty(navigator, 'clipboard', {
        configurable: true,
        value: { writeText: async (teks) => { window.__disalin.push(teks); } },
      });
    },
  });
  await page.click('#btn-bagikan');
  await page.waitForFunction(() => window.__share === 1);
  await page.waitForTimeout(200);
  assert.equal(await page.isVisible('#bagikan-status'), false, 'tidak ada pesan gagal');
  assert.equal(await page.textContent('#bagikan-status'), '');
  assert.deepEqual(await page.evaluate(() => window.__disalin), [], 'tidak menyalin diam-diam');
});

test('MP-24: tanpa dukungan navigator.share, teks disalin dan muncul "Teks disalin"', async (t) => {
  const { page } = await buka(t, {
    init: () => {
      Object.defineProperty(navigator, 'share', { configurable: true, value: undefined });
      window.__disalin = [];
      Object.defineProperty(navigator, 'clipboard', {
        configurable: true,
        value: { writeText: async (teks) => { window.__disalin.push(teks); } },
      });
    },
  });
  assert.equal(await page.evaluate(() => typeof navigator.share), 'undefined');
  await page.click('#btn-bagikan');
  await page.waitForFunction(() => !document.getElementById('bagikan-status').hidden);
  assert.equal((await page.textContent('#bagikan-status')).trim(), 'Teks disalin');
  const disalin = await page.evaluate(() => window.__disalin);
  assert.deepEqual(disalin, [TEKS_BAGIKAN]);
  assert.equal((disalin[0].match(/https:\/\//g) || []).length, 1, 'tautan tidak dobel');
});

test('MP-24: tombol bagikan utuh di lebar 360 px dan changelog memuat poinnya', async (t) => {
  const { page } = await buka(t, { viewport: { width: 360, height: 780 } });
  const ukur = await page.evaluate(() => {
    const tombol = document.getElementById('btn-bagikan').getBoundingClientRect();
    return {
      lebar: tombol.width,
      tinggi: tombol.height,
      kiri: tombol.left,
      kanan: tombol.right,
      overflow: document.documentElement.scrollWidth > window.innerWidth,
    };
  });
  assert.ok(ukur.lebar > 0 && ukur.tinggi >= 44, 'target sentuh minimal 44px');
  assert.ok(ukur.kiri >= 0 && ukur.kanan <= 360, 'tombol tidak meluber');
  assert.equal(ukur.overflow, false, 'tidak ada gulir ke samping');

  await page.evaluate(() => { document.getElementById('changelog').open = true; });
  const judul = await page.$$eval('#changelog .changelog-tanggal', (els) => els.map((e) => e.textContent.trim()));
  const isi = await page.$$eval('#changelog .changelog-poin li', (els) => els.map((e) => e.textContent.trim()));
  const hari = new Date();
  const nama = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
  const tanggal = `${hari.getDate()} ${nama[hari.getMonth()]} ${hari.getFullYear()}`;
  assert.equal(judul[0], tanggal);
  assert.equal(isi.includes('Bagikan aplikasi ke teman'), true);
  assert.equal(isi.filter((x) => x === 'Bagikan aplikasi ke teman').length, 1);
  assert.equal(isi.includes('Kirim masukan langsung dari aplikasi'), true, 'bagian MP-23 sudah dikerjakan');
});
