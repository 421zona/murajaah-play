// Tes A3: target sentuh < 44 px dan teks < 12 px di Pengaturan/Beranda, plus
// kartu sorotan Warna Tajwid yang menempel di kiri (patokan AGENTS.md).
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

test('A3: teks target di tombol Beranda minimal 12 px di 320 dan 360', async (t) => {
  for (const lebar of [320, 360]) {
    const { page } = await buka(t, {}, { width: lebar, height: 800 });
    const ukur = await page.evaluate(() =>
      [...document.querySelectorAll('.btn-home-latihan-target')].map((el) => {
        const r = el.getBoundingClientRect();
        const b = el.closest('.btn-home-latihan').getBoundingClientRect();
        return {
          teks: el.textContent.trim(),
          fs: parseFloat(getComputedStyle(el).fontSize),
          lebar: Math.round(r.width),
          tombol: { kiri: Math.round(b.left), kanan: Math.round(b.right), tinggi: Math.round(b.height) },
        };
      })
    );
    assert.ok(ukur.length >= 2, 'tombol latihan Beranda ada');
    for (const u of ukur) {
      assert.ok(u.fs >= 12, `teks "${u.teks}" ${u.fs}px di ${lebar}px`);
      assert.ok(u.tombol.kiri >= 0 && u.tombol.kanan <= lebar, 'tombol muat di layar');
      assert.ok(u.tombol.tinggi >= 44, 'tombol Beranda tetap cukup tinggi');
    }
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0, 'tanpa gulir menyamping');
  }
});

test('A3: semua tombol di panel Pengaturan minimal 44 px (Mandiri dan Dampingi)', async (t) => {
  for (const presetAnak of ['mandiri', 'dampingi']) {
    const { page } = await buka(t, { presetAnak, modeLengkap: presetAnak === 'mandiri' });
    await page.click('.topbar button[data-view="daftar"]');
    await page.waitForFunction(() => document.body.dataset.view === 'daftar');
    const kecil = await page.evaluate(() =>
      [...document.querySelectorAll('.side-panel button, .side-panel select, .side-panel a[href]')]
        .filter((el) => {
          const r = el.getBoundingClientRect();
          const s = getComputedStyle(el);
          return r.width > 0 && r.height > 0 && s.display !== 'none' && s.visibility !== 'hidden';
        })
        .map((el) => {
          const r = el.getBoundingClientRect();
          return {
            teks: (el.getAttribute('aria-label') || el.textContent || el.id).trim().replace(/\s+/g, ' ').slice(0, 34),
            l: Math.round(r.width), t: Math.round(r.height),
          };
        })
        .filter((x) => x.l < 44 || x.t < 44)
    );
    assert.deepEqual(kecil, [], `tombol Pengaturan di bawah 44 px (${presetAnak})`);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0, 'tanpa gulir menyamping');
  }
});

test('A3: kartu sorotan Warna Tajwid punya jarak kiri dan teks tetap sejajar', async (t) => {
  const { page } = await buka(t, { presetAnak: 'dampingi', mode: 'baca', activeSurahId: 'an-nas' });
  await page.click('#btn-lanjut');
  await page.waitForFunction(() => document.body.dataset.view === 'latihan');
  await page.click('#petunjuk-tajwid');
  await page.waitForFunction(() => document.body.dataset.view === 'daftar');
  await page.waitForFunction(() => document.getElementById('setting-tajwid').classList.contains('is-sorot'));
  const ukur = await page.evaluate(() => {
    const row = document.getElementById('setting-tajwid');
    const label = row.querySelector('.setting-label');
    const panel = row.closest('.side-panel');
    const rb = row.getBoundingClientRect();
    const lb = label.getBoundingClientRect();
    const pb = panel.getBoundingClientRect();
    return {
      padKiri: parseFloat(getComputedStyle(row).paddingLeft),
      jarakKiri: Math.round(lb.left - rb.left),
      rowKiri: Math.round(rb.left), panelKiri: Math.round(pb.left), panelKanan: Math.round(pb.right), rowKanan: Math.round(rb.right),
    };
  });
  assert.ok(ukur.padKiri >= 8, `padding kiri sorotan ${ukur.padKiri}px`);
  assert.ok(ukur.jarakKiri >= 8, `teks ${ukur.jarakKiri}px dari tepi kartu`);
  assert.ok(ukur.rowKiri >= ukur.panelKiri && ukur.rowKanan <= ukur.panelKanan, 'kartu sorot tetap di dalam panel');
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0, 'tanpa gulir menyamping');
});
