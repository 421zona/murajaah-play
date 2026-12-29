// Tes A2: tombol besar "Dengar" di Beranda harus memutar ayat, bukan hanya membuka halaman.
// Jalankan: npm ci && npm run test:ui (butuh CHROME_PATH bila Chrome tidak terpasang).
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const KEY = 'hafalan_juz30_state_v2';
const AUDIO_MP3 = await readFile(join(ROOT, 'tests/fixtures/audio.mp3'));
const MIME = {
  '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css',
  '.json': 'application/json', '.svg': 'image/svg+xml',
  '.mp3': 'audio/mpeg',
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
  browser = await chromium.launch(path ? { executablePath: path } : { channel: 'chrome' });
});

after(async () => {
  await browser?.close();
  server?.close();
});

async function buka(t, state = {}) {
  const context = await browser.newContext({ viewport: { width: 360, height: 780 } });
  const page = await context.newPage();
  page.setDefaultTimeout(10_000);
  const galat = [];
  page.on('pageerror', (e) => galat.push(e.message));
  t.after(async () => {
    await context.close();
    assert.deepEqual(galat, []);
  });
  await page.route('**/*.mp3', (r) =>
    r.fulfill({ status: 200, contentType: 'audio/mpeg', body: AUDIO_MP3 })
  );
  await page.addInitScript(([k, s]) => {
    localStorage.setItem(k, JSON.stringify(s));
  }, [
    KEY,
    {
      mode: 'baca',
      progress: { 'an-nas': {} },
      pengenalanSelesai: true,
      ...state,
    },
  ]);
  await page.goto(url);
  await page.waitForSelector('#workspace:not([hidden])');
  return { context, page };
}

const sedangMemutar = (page) => page.waitForFunction(() => {
  const audio = document.querySelector('#audio-ayah');
  return !audio.paused && audio.currentTime > 0;
});

const mp3Diminta = (page) => {
  const diminta = [];
  page.on('request', (r) => {
    if (r.url().endsWith('.mp3')) diminta.push(new URL(r.url()).pathname);
  });
  return diminta;
};

test('A2: satu klik Dengar di Beranda langsung memutar ayat', async (t) => {
  const { page } = await buka(t);
  const diminta = mp3Diminta(page);
  await page.click('#btn-home-dengar');

  await page.waitForFunction(() => document.body.dataset.view === 'latihan');
  await sedangMemutar(page);

  assert.equal(await page.locator('#audio-modal').isVisible(), false, 'tanpa modal unduhan');
  assert.equal((await page.textContent('#dengar-label')).trim(), 'Hentikan');
  assert.deepEqual([...new Set(diminta)], ['/data/Alafasy_128kbps/114001.mp3'], 'berkas ayat yang diputar');
});

test('A2: Beranda Dengar memutar ayat terakhir yang dibuka (Al-Fatihah ayat 2)', async (t) => {
  const { page } = await buka(t, { surahDiunduh: ['al-fatihah'] });
  const diminta = mp3Diminta(page);

  await page.click('.juz-kartu[data-juz="1"]');
  await page.waitForSelector('.buku[data-surah="al-fatihah"]');
  await page.click('.buku[data-surah="al-fatihah"]');
  await page.waitForFunction(() =>
    document.body.dataset.view === 'latihan' &&
    /Ayat 1\/7/.test(document.getElementById('ayah-position').textContent)
  );
  await page.click('#btn-next-ayah');
  await page.waitForFunction(() => /Ayat 2\/7/.test(document.getElementById('ayah-position').textContent));

  await page.click('.btn-ke-rak');
  await page.waitForFunction(() => document.body.dataset.view === 'rak');
  await page.click('#btn-home-dengar');

  await page.waitForFunction(() => document.body.dataset.view === 'latihan');
  await sedangMemutar(page);

  assert.equal((await page.textContent('#dengar-label')).trim(), 'Hentikan');
  assert.match([...new Set(diminta)].at(-1), /001002\.mp3$/, 'Al-Fatihah ayat 2');
});

test('A2: Susun dan Uji di Beranda tetap tidak memutar audio', async (t) => {
  const { page } = await buka(t, { presetAnak: 'mandiri' });
  const diminta = mp3Diminta(page);

  for (const [id, mode] of [['btn-home-susun', 'susun'], ['btn-home-uji', 'uji']]) {
    await page.click(`#${id}`);
    await page.waitForFunction((m) =>
      document.body.dataset.view === 'latihan' &&
      document.querySelector('.mode-btn.is-active')?.dataset.mode === m,
    mode);
    assert.equal(await page.evaluate(() => document.getElementById('audio-ayah').paused), true, `${id} tidak memutar audio`);
    await page.click('.btn-ke-rak');
    await page.waitForFunction(() => document.body.dataset.view === 'rak');
  }
  assert.deepEqual(diminta, [], 'tidak ada permintaan audio');
});
