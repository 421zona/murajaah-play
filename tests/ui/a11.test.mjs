// Tes UI pengingat harian lewat kalender HP (MP-13, A11).
// Menu berbagi dipalsukan lewat addInitScript; jalur unduh memakai unduhan
// sungguhan Chromium. Tidak ada yang mengirim data ke luar.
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

/** Buka aplikasi lalu Pengaturan; semai state sekali per tab. */
async function buka(t, { viewport = { width: 360, height: 780 }, state = {}, init } = {}) {
  const context = await browser.newContext({ viewport, acceptDownloads: true });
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

test('A11: kartu Pengingat harian ada di Pengaturan dengan jam bawaan 18:30', async (t) => {
  const { page } = await buka(t);
  assert.equal(await page.isVisible('#kartu-pengingat'), true);
  assert.equal((await page.textContent('#kartu-pengingat .panel-title')).trim(), 'Pengingat harian');
  assert.equal(await page.inputValue('#pengingat-jam'), '18:30');
  assert.equal((await page.textContent('#btn-pengingat-kalender')).trim(), 'Tambahkan ke kalender');
  const ket = (await page.textContent('#kartu-pengingat .pengingat-keterangan')).trim();
  assert.equal(ket, 'Untuk mematikan, hapus acaranya di kalender.');
  assert.equal(await page.isVisible('#pengingat-status'), false, 'status awal tersembunyi');
});

test('A11: jalur menu berbagi mengirim berkas .ics dengan jam pilihan', async (t) => {
  const { page } = await buka(t, {
    init: () => {
      window.__berkas = [];
      Object.defineProperty(navigator, 'canShare', {
        configurable: true,
        value: (data) => Boolean(data && data.files && data.files.length === 1),
      });
      Object.defineProperty(navigator, 'share', {
        configurable: true,
        value: async (data) => {
          const file = data.files[0];
          window.__berkas.push({ name: file.name, type: file.type, isi: await file.text() });
        },
      });
    },
  });
  await page.fill('#pengingat-jam', '04:45');
  let unduh = 0;
  page.on('download', () => { unduh += 1; });
  await page.click('#btn-pengingat-kalender');
  await page.waitForFunction(() => window.__berkas.length === 1);
  const berkas = await page.evaluate(() => window.__berkas[0]);
  assert.equal(berkas.name, 'murajaah-pengingat.ics');
  assert.equal(berkas.type, 'text/calendar');
  assert.match(berkas.isi, /^BEGIN:VCALENDAR\r\n/);
  assert.match(berkas.isi, /\r\nDTSTART:\d{8}T044500\r\n/);
  assert.match(berkas.isi, /\r\nDTEND:\d{8}T050000\r\n/);
  assert.match(berkas.isi, /\r\nRRULE:FREQ=DAILY\r\n/);
  assert.match(berkas.isi, /\r\nUID:murajaah-pengingat@421zona\r\n/);
  assert.match(berkas.isi, /\r\nBEGIN:VALARM\r\nACTION:DISPLAY\r\nTRIGGER:PT0S\r\n/);
  assert.equal(/[^\r]\n/.test(berkas.isi), false, 'hanya CRLF');
  await page.waitForFunction(() => !document.getElementById('pengingat-status').hidden);
  assert.match((await page.textContent('#pengingat-status')).trim(), /dibagikan/i);
  await page.waitForTimeout(300);
  assert.equal(unduh, 0, 'tidak mengunduh saat berbagi dipakai');
});

test('A11: membatalkan menu berbagi tidak memunculkan pesan dan tidak mengunduh', async (t) => {
  const { page } = await buka(t, {
    init: () => {
      window.__share = 0;
      Object.defineProperty(navigator, 'canShare', { configurable: true, value: () => true });
      Object.defineProperty(navigator, 'share', {
        configurable: true,
        value: async () => {
          window.__share += 1;
          const err = new Error('Dibatalkan');
          err.name = 'AbortError';
          throw err;
        },
      });
    },
  });
  let unduh = 0;
  page.on('download', () => { unduh += 1; });
  await page.click('#btn-pengingat-kalender');
  await page.waitForFunction(() => window.__share === 1);
  await page.waitForTimeout(300);
  assert.equal(await page.isVisible('#pengingat-status'), false);
  assert.equal(unduh, 0);
});

test('A11: tanpa dukungan berbagi berkas, .ics diunduh dan isinya benar (18:30)', async (t) => {
  const { page } = await buka(t, {
    init: () => {
      Object.defineProperty(navigator, 'share', { configurable: true, value: undefined });
    },
  });
  assert.equal(await page.evaluate(() => typeof navigator.share), 'undefined');
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.click('#btn-pengingat-kalender'),
  ]);
  assert.equal(download.suggestedFilename(), 'murajaah-pengingat.ics');
  const isi = await readFile(await download.path(), 'utf8');
  assert.match(isi, /\r\nDTSTART:\d{8}T183000\r\n/);
  assert.match(isi, /\r\nDTEND:\d{8}T184500\r\n/);
  assert.match(isi, /\r\nRRULE:FREQ=DAILY\r\n/);
  assert.match(isi, /\r\nUID:murajaah-pengingat@421zona\r\n/);
  assert.match(isi, /\r\nTRIGGER:PT0S\r\n/);
  assert.equal(/[^\r]\n/.test(isi), false, 'hanya CRLF');
  await page.waitForFunction(() => !document.getElementById('pengingat-status').hidden);
  assert.match((await page.textContent('#pengingat-status')).trim(), /diunduh/i);
});

test('A11: kartu utuh di 360 px — tombol 44 px, teks 12 px, tanpa gulir samping', async (t) => {
  const { page } = await buka(t, { viewport: { width: 360, height: 780 } });
  const ukur = await page.evaluate(() => {
    const tombol = document.getElementById('btn-pengingat-kalender').getBoundingClientRect();
    const jam = document.getElementById('pengingat-jam').getBoundingClientRect();
    const ket = document.querySelector('#kartu-pengingat .pengingat-keterangan');
    const label = document.querySelector('#kartu-pengingat .field-label');
    const ukuran = (el) => parseFloat(getComputedStyle(el).fontSize);
    return {
      tombol: { w: tombol.width, h: tombol.height, kiri: tombol.left, kanan: tombol.right },
      jam: { h: jam.height, kanan: jam.right },
      teks: [ukuran(ket), ukuran(label)],
      overflow: document.documentElement.scrollWidth > window.innerWidth,
    };
  });
  assert.ok(ukur.tombol.w > 0 && ukur.tombol.h >= 44, `tombol ≥44 px (${ukur.tombol.h})`);
  assert.ok(ukur.tombol.kiri >= 0 && ukur.tombol.kanan <= 360, 'tombol tidak meluber');
  assert.ok(ukur.jam.h >= 44, `isian jam ≥44 px (${ukur.jam.h})`);
  assert.ok(ukur.jam.kanan <= 360, 'isian jam tidak meluber');
  for (const px of ukur.teks) assert.ok(px >= 12, `teks ≥12 px (${px})`);
  assert.equal(ukur.overflow, false, 'tidak ada gulir ke samping');
});
