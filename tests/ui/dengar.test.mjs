// Tes MP-26: tombol Dengar langsung memutar ayat itu, tanpa modal unduhan.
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

/** Buka aplikasi seukuran HP, lalu buka An-Nas dari rak Juz 30. */
async function buka(t, { lebar = 360, tinggi = 780 } = {}) {
  const context = await browser.newContext({ viewport: { width: lebar, height: tinggi } });
  const page = await context.newPage();
  page.setDefaultTimeout(10_000);
  const galat = [];
  page.on('pageerror', (e) => galat.push(e.message));
  t.after(async () => {
    await context.close();
    assert.deepEqual(galat, []);
  });
  await page.addInitScript(([k, s]) => {
    localStorage.setItem(k, JSON.stringify(s));
  }, [
    KEY,
    {
      activeSurahId: 'an-nas',
      mode: 'baca',
      progress: { 'an-nas': {} },
      pengenalanSelesai: true,
    },
  ]);
  await page.goto(url);
  await page.waitForSelector('#workspace:not([hidden])');
  await page.click('.juz-kartu[data-juz="30"]');
  await page.waitForSelector('#juz-inline:not([hidden])');
  await page.click('#btn-lanjut');
  await page.waitForSelector('#btn-dengar');
  return { context, page };
}

async function layaniMp3(page) {
  await page.route('**/*.mp3', (r) =>
    r.fulfill({ status: 200, contentType: 'audio/mpeg', body: AUDIO_MP3 })
  );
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

test('MP-26 (a): belum diunduh dan online, Dengar langsung memutar tanpa modal', async (t) => {
  const { page } = await buka(t);
  await layaniMp3(page);
  const diminta = mp3Diminta(page);
  assert.equal(await page.locator('#btn-unduh-audio').isVisible(), false, 'belum ada tawaran unduh');

  await page.click('#btn-dengar');
  await sedangMemutar(page);
  assert.equal(await page.locator('#audio-modal').isVisible(), false, 'tanpa modal');
  assert.deepEqual([...new Set(diminta)], ['/data/Alafasy_128kbps/114001.mp3'], 'hanya satu berkas ayat');
  assert.equal(await page.textContent('#dengar-status'), '');
  assert.equal(await page.textContent('#dengar-label'), 'Hentikan');
});

test('MP-26 (b): pindah ayat lalu Dengar tetap tanpa modal', async (t) => {
  const { page } = await buka(t);
  await layaniMp3(page);
  const diminta = mp3Diminta(page);

  await page.click('#btn-dengar');
  await sedangMemutar(page);
  await page.click('#btn-next-ayah');
  await page.click('#btn-dengar');
  await sedangMemutar(page);

  assert.equal(await page.locator('#audio-modal').isVisible(), false, 'tanpa modal');
  const unik = [...new Set(diminta)];
  assert.equal(unik.length, 2, 'satu berkas per ayat yang diputar');
  assert.match(unik.at(-1), /114002\.mp3$/);
  assert.equal(await page.getAttribute('#audio-ayah', 'src'), 'https://everyayah.com/data/Alafasy_128kbps/114002.mp3');
});

test('MP-26 (c): offline dan ayat belum tersimpan, pesan tampil tanpa permintaan dan tanpa modal', async (t) => {
  const { context, page } = await buka(t);
  await layaniMp3(page);
  const diminta = mp3Diminta(page);
  await context.setOffline(true);

  await page.click('#btn-dengar');
  await page.waitForFunction(() => document.querySelector('#dengar-status').textContent !== '');
  assert.equal(
    await page.textContent('#dengar-status'),
    'Audio belum tersedia offline. Unduh dulu, ya.'
  );
  assert.equal(await page.locator('#audio-modal').isVisible(), false, 'tanpa modal');
  assert.deepEqual(diminta, [], 'tidak ada permintaan audio');
  assert.equal(await page.getAttribute('#audio-ayah', 'src'), null);
  assert.equal(await page.locator('#btn-unduh-audio').isVisible(), false);
});

test('MP-26: ayat yang pernah diputar (ada di cache audio) diputar lagi tanpa paket', async (t) => {
  const { page } = await buka(t);
  await layaniMp3(page);
  await page.evaluate(async () => {
    const cache = await caches.open('hafalan-juz30-audio-v1');
    await cache.put(
      new URL('audio/qari/114/001.mp3', location.href).href,
      new Response(new Uint8Array([1, 2, 3]), { headers: { 'content-type': 'audio/mpeg' } })
    );
  });

  await page.click('#btn-dengar');
  await page.waitForFunction(() => document.querySelector('#dengar-label').textContent === 'Hentikan');
  assert.equal(await page.locator('#audio-modal').isVisible(), false, 'tanpa modal');
  assert.equal(await page.getAttribute('#audio-ayah', 'src'), 'audio/qari/114/001.mp3');
  // Paket/surah belum terunduh, jadi tawaran unduh tetap muncul.
  await page.waitForSelector('#btn-unduh-audio:not([hidden])');
});

test('MP-26 (d): tombol unduh muncul setelah memutar dan membuka modal 51,2 MB', async (t) => {
  const { page } = await buka(t);
  await layaniMp3(page);

  await page.click('#btn-dengar');
  await sedangMemutar(page);
  await page.waitForSelector('#btn-unduh-audio:not([hidden])');
  assert.equal(
    (await page.textContent('#btn-unduh-audio')).trim(),
    'Unduh untuk offline (51,2 MB)'
  );

  await page.click('#btn-unduh-audio');
  await page.waitForSelector('#audio-modal:not([hidden])');
  await page.waitForFunction(() =>
    document.querySelector('#btn-audio-utama').textContent.startsWith('Unduh paket')
  );
  assert.match(await page.textContent('#audio-modal-judul'), /^Audio Juz 30$/);
  assert.match(await page.textContent('#audio-modal-desc'), /51,2 MB/);
  assert.match(await page.textContent('#btn-audio-utama'), /Unduh paket \(51,2 MB\)/);
});

test('MP-26: tombol unduh tidak tampil bila paket sudah terunduh', async (t) => {
  const { page } = await buka(t);
  await layaniMp3(page);
  await page.evaluate(async () => {
    const cache = await caches.open('hafalan-juz30-audio-v1');
    await cache.put(
      new URL('audio/qari/status/paket-juz30.json', location.href).href,
      new Response('{}', { headers: { 'content-type': 'application/json' } })
    );
  });

  await page.click('#btn-dengar');
  await sedangMemutar(page);
  await page.waitForTimeout(150);
  assert.equal(await page.locator('#btn-unduh-audio').isVisible(), false);
  assert.equal(await page.getAttribute('#audio-ayah', 'src'), 'audio/qari/114/001.mp3');
});

test('MP-26 (e): baris Dengar dan tombol unduh utuh di 360 px', async (t) => {
  const { page } = await buka(t, { lebar: 360, tinggi: 780 });
  await layaniMp3(page);
  await page.click('#btn-dengar');
  await sedangMemutar(page);
  await page.waitForSelector('#btn-unduh-audio:not([hidden])');

  const ukur = await page.evaluate(() => {
    const kotak = (sel) => {
      const el = document.querySelector(sel);
      const r = el.getBoundingClientRect();
      return {
        kiri: Math.round(r.left),
        kanan: Math.round(r.right),
        atas: Math.round(r.top),
        bawah: Math.round(r.bottom),
        utuh: el.scrollWidth <= el.clientWidth,
      };
    };
    return {
      overflow: document.documentElement.scrollWidth - window.innerWidth,
      bar: kotak('.dengar-bar'),
      dengar: kotak('#btn-dengar'),
      ulang: kotak('#btn-ulang-audio'),
      unduh: kotak('#btn-unduh-audio'),
    };
  });

  assert.equal(ukur.overflow, 0, 'tidak ada gulir ke samping');
  for (const [nama, k] of Object.entries({ dengar: ukur.dengar, ulang: ukur.ulang, unduh: ukur.unduh })) {
    assert.ok(k.kiri >= 0 && k.kanan <= 360.5, `${nama} tidak meluber (${k.kiri}..${k.kanan})`);
    assert.equal(k.utuh, true, `${nama} tidak terpotong`);
  }
  assert.ok(ukur.unduh.atas >= ukur.bar.bawah - 1, 'tombol unduh di bawah baris Dengar');
});
