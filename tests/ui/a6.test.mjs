// Tes A6: sisa ukuran kecil dari A3 — tinggi sentuh ringkasan
// "Keterangan warna tajwid" (minimal 44 px) dan teks .home-juz-eyebrow
// (minimal 12 px) di hp360, fold750, dan ipad.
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
const UKURAN = [
  ['hp360', 360, 800],
  ['fold750', 750, 676],
  ['ipad', 1024, 768],
];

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

async function buka(t, state = {}, ukuran = { width: 360, height: 800 }) {
  const context = await browser.newContext({ viewport: ukuran });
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
  }, [KEY, { pengenalanSelesai: true, mode: 'susun', activeSurahId: 'al-ikhlas', ...state }]);
  await page.goto(url);
  await page.waitForSelector('#workspace:not([hidden])');
  await page.waitForTimeout(300);
  return { context, page };
}

test('A6: ringkasan "Keterangan warna tajwid" minimal 44 px di hp360, fold750, ipad', async (t) => {
  for (const [nama, lebar, tinggi] of UKURAN) {
    for (const presetAnak of ['mandiri', 'dampingi']) {
      const { page } = await buka(
        t,
        { presetAnak, modeLengkap: presetAnak === 'mandiri' },
        { width: lebar, height: tinggi }
      );
      await page.click('.topbar button[data-view="daftar"]');
      await page.waitForFunction(() => document.body.dataset.view === 'daftar');
      const ukur = await page.evaluate(() => {
        const s = document.querySelector('.tajwid-legend summary');
        const r = s.getBoundingClientRect();
        const cs = getComputedStyle(s);
        return {
          teks: s.textContent.trim(),
          tinggi: r.height,
          lebar: r.width,
          fontSize: parseFloat(cs.fontSize),
          overflow: document.documentElement.scrollWidth - innerWidth,
        };
      });
      assert.match(ukur.teks, /Keterangan warna tajwid/);
      assert.ok(ukur.tinggi >= 44, `tinggi ringkasan ${ukur.tinggi.toFixed(2)}px di ${nama} (${presetAnak})`);
      assert.ok(ukur.lebar >= 44, `lebar ringkasan ${ukur.lebar.toFixed(0)}px di ${nama} (${presetAnak})`);
      assert.equal(ukur.overflow, 0, `tanpa gulir menyamping di ${nama} (${presetAnak})`);
      // Ringkasan tetap bisa dibuka dan isinya muncul.
      await page.click('.tajwid-legend summary');
      const terbuka = await page.evaluate(() => {
        const d = document.querySelector('.tajwid-legend');
        const li = d.querySelectorAll('#tajwid-legend-list li');
        return { open: d.open, butir: li.length };
      });
      assert.equal(terbuka.open, true, 'ringkasan bisa dibuka');
      assert.ok(terbuka.butir > 0, 'daftar warna tajwid terisi');
    }
  }
});

test('A6: teks .home-juz-eyebrow minimal 12 px di hp360, fold750, ipad', async (t) => {
  for (const [nama, lebar, tinggi] of UKURAN) {
    for (const presetAnak of ['mandiri', 'dampingi']) {
      const { page } = await buka(
        t,
        { presetAnak, modeLengkap: presetAnak === 'mandiri' },
        { width: lebar, height: tinggi }
      );
      const ukur = await page.evaluate(() => {
        const el = document.querySelector('.home-juz-eyebrow');
        const cs = getComputedStyle(el);
        const r = el.getBoundingClientRect();
        return {
          teks: el.textContent.trim(),
          fontSize: parseFloat(cs.fontSize),
          tinggi: r.height,
          overflow: document.documentElement.scrollWidth - innerWidth,
        };
      });
      assert.equal(ukur.teks, 'Beranda');
      assert.ok(ukur.fontSize >= 12, `teks ${ukur.fontSize}px di ${nama} (${presetAnak})`);
      assert.equal(ukur.overflow, 0, `tanpa gulir menyamping di ${nama} (${presetAnak})`);
    }
  }
});
