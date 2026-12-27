// Tes tampilan: tulisan Arab tidak boleh kehilangan tinta saat Warna Tajwid
// menyala, dan daftar surah di Jelajah tidak boleh tergencet.
// Jalankan: npm ci && CHROME_PATH=<chromium> npm run test:ui
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const KEY = 'hafalan_juz30_state_v2';
const SIMPAN = process.env.POTRET_DIR; // opsional: folder untuk gambar pembanding
const MIME = {
  '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css',
  '.json': 'application/json', '.svg': 'image/svg+xml',
  '.ttf': 'font/ttf', '.woff2': 'font/woff2',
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

async function buka(state, viewport = { width: 390, height: 900 }) {
  const context = await browser.newContext({ viewport, deviceScaleFactor: 3, reducedMotion: 'reduce' });
  const page = await context.newPage();
  page.setDefaultTimeout(10_000);
  await page.addInitScript(([k, s]) => localStorage.setItem(k, JSON.stringify(s)), [
    KEY,
    { pengenalanSelesai: true, presetAnak: 'mandiri', modeLengkap: true, progress: {}, ...state },
  ]);
  await page.goto(url);
  await page.waitForSelector('#workspace:not([hidden])');
  return { context, page };
}

async function potret(state, tombol, sasaran, nama) {
  const { context, page } = await buka(state);
  await page.click(tombol);
  await page.waitForSelector(sasaran);
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(400);
  const gambar = await page.locator(sasaran).screenshot({ type: 'png', animations: 'disabled' });
  await context.close();
  if (SIMPAN) {
    await mkdir(SIMPAN, { recursive: true });
    await writeFile(join(SIMPAN, `${nama}.png`), gambar);
  }
  return gambar;
}

/** Jumlah piksel yang bertinta saat warna mati tetapi kosong saat warna menyala. */
async function tintaHilang(mati, nyala) {
  const page = await browser.newPage();
  const hasil = await page.evaluate(async (sumber) => {
    const [a, b] = await Promise.all(sumber.map(async (src) => {
      const img = new Image();
      img.src = src;
      await img.decode();
      const c = new OffscreenCanvas(img.width, img.height);
      const g = c.getContext('2d');
      g.drawImage(img, 0, 0);
      return { w: img.width, h: img.height, d: g.getImageData(0, 0, img.width, img.height).data };
    }));
    let bertinta = 0;
    let hilang = 0;
    for (let i = 0; i < a.d.length; i += 4) {
      if (a.d[i] + a.d[i + 1] + a.d[i + 2] >= 300) continue;
      bertinta += 1;
      if (b.d[i] + b.d[i + 1] + b.d[i + 2] > 560) hilang += 1;
    }
    return { sama: a.w === b.w && a.h === b.h, bertinta, hilang };
  }, [mati, nyala].map((g) => `data:image/png;base64,${g.toString('base64')}`));
  await page.close();
  return hasil;
}

const CONTOH = [['an-nas', 0], ['an-nas', 4], ['al-falaq', 3], ['al-kautsar', 0], ['al-qadr', 0], ['al-qadr', 3], ['al-asr', 2]];

for (const arabicFont of ['mushaf', 'jelas']) {
  test(`Warna Tajwid tidak memotong tanda baca dan huruf (huruf ${arabicFont})`, async () => {
    const { surah } = JSON.parse(await readFile(join(ROOT, 'data/juz30-ramah-anak.json'), 'utf8'));
    const lain = await Promise.all(['juz30-tengah', 'juz30-sample'].map(async (f) => JSON.parse(await readFile(join(ROOT, `data/${f}.json`), 'utf8')).surah));
    const ada = new Set([...surah, ...lain.flat()].map((s) => s.id));
    const laporan = [];
    for (const [activeSurahId, activeAyahIndex] of CONTOH.filter(([id]) => ada.has(id))) {
      const dasar = { activeSurahId, activeAyahIndex, arabicFont, mode: 'baca' };
      const nama = `baca_${arabicFont}_${activeSurahId}_${activeAyahIndex + 1}`;
      const mati = await potret({ ...dasar, tajwidColors: false }, '#btn-home-dengar', '#chunks-container', `${nama}_mati`);
      const nyala = await potret({ ...dasar, tajwidColors: true }, '#btn-home-dengar', '#chunks-container', `${nama}_nyala`);
      laporan.push({ nama, ...(await tintaHilang(mati, nyala)) });
    }
    // Halaman mushaf di mode Susun: satu ayat bisa terbagi beberapa baris.
    for (const [id, jumlah] of [['an-nas', 6], ['al-qadr', 5]].filter(([s]) => ada.has(s))) {
      const dasar = { activeSurahId: id, activeAyahIndex: 0, arabicFont, mode: 'susun', levelSelesai: Array.from({ length: jumlah }, (_, i) => `${id}:${i + 1}`) };
      const nama = `halaman_${arabicFont}_${id}`;
      const mati = await potret({ ...dasar, tajwidColors: false }, '#btn-home-susun', '#halaman-isi', `${nama}_mati`);
      const nyala = await potret({ ...dasar, tajwidColors: true }, '#btn-home-susun', '#halaman-isi', `${nama}_nyala`);
      laporan.push({ nama, ...(await tintaHilang(mati, nyala)) });
    }
    console.log(laporan.map((l) => `${l.nama}: hilang ${l.hilang} dari ${l.bertinta}`).join('\n'));
    assert.ok(laporan.length >= 6, 'contoh ayat terbaca');
    assert.deepEqual(laporan.filter((l) => !l.sama || l.bertinta < 1000 || l.hilang > 12), []);
  });
}

test('Jelajah: tiap kartu surah utuh di Juz 29 dan 30', async () => {
  for (const viewport of [{ width: 360, height: 800 }, { width: 750, height: 676 }]) {
    const { context, page } = await buka({ activeSurahId: 'an-nas', mode: 'baca' }, viewport);
    await page.click('#btn-jelajah');
    for (const juz of ['29', '30']) {
      await page.selectOption('#jelajah-juz', juz);
      const tergencet = await page.evaluate(() => [...document.querySelectorAll('#jelajah-daftar .jelajah-surah')]
        .filter((el) => {
          const k = el.getBoundingClientRect();
          return el.scrollHeight > el.clientHeight + 1 || [...el.children].some((c) => {
            const r = c.getBoundingClientRect();
            return r.top < k.top - 0.5 || r.bottom > k.bottom + 0.5;
          });
        }).map((el) => el.dataset.surah));
      assert.deepEqual(tergencet, [], `Juz ${juz} di ${viewport.width}px`);
      const gambarLayar = await page.screenshot();
      if (SIMPAN) await mkdir(SIMPAN, { recursive: true }).then(() => writeFile(join(SIMPAN, `jelajah_${viewport.width}_juz${juz}.png`), gambarLayar));
    }
    await context.close();
  }
});
