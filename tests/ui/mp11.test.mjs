// Tes MP-11: kartu pertama Panduan awal bertanya "Untuk siapa?" dan memasang preset.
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
const DAMPINGI = { modeLengkap: false, arabicFont: 'jelas', arabicSize: 'lg', tajwidColors: false };
const MANDIRI = { modeLengkap: true, arabicFont: 'mushaf', arabicSize: 'md', tajwidColors: true };
const PILIHAN = {
  dampingi: { label: 'Anak 5–7 tahun', ket: 'Didampingi, huruf besar, 6 surah dulu', judul: 'Dengar, tirukan, lalu susun' },
  'anak-8': { label: 'Anak 8 tahun ke atas', ket: 'Mandiri, semua latihan terbuka', judul: 'Dengar, susun, lalu uji' },
  dewasa: { label: 'Dewasa', ket: 'Semua latihan dan warna tajwid', judul: 'Dengar, susun, lalu uji' },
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

/** Buka aplikasi dengan state tertentu (atau tanpa state = pengguna baru). */
async function bukaApp(t, state = null, viewport = { width: 390, height: 780 }) {
  const context = await browser.newContext({ viewport });
  const page = await context.newPage();
  page.setDefaultTimeout(10_000);
  const galat = [];
  page.on('pageerror', (e) => galat.push(e.message));
  t.after(async () => {
    await context.close();
    assert.deepEqual(galat, []);
  });
  if (state) {
    await page.addInitScript(([k, s]) => {
      if (sessionStorage.getItem('__seeded__')) return;
      sessionStorage.setItem('__seeded__', '1');
      localStorage.setItem(k, JSON.stringify(s));
    }, [KEY, state]);
  }
  await page.goto(url);
  await page.waitForSelector('#workspace:not([hidden])');
  return page;
}

const bacaState = (page, k = KEY) => page.evaluate((key) => JSON.parse(localStorage.getItem(key)), k);

/** Cocokkan preferensi yang terpasang di state dan DOM dengan preset yang diharapkan. */
async function periksaPreset(page, preset) {
  const s = await bacaState(page);
  const harap = preset === 'mandiri' ? MANDIRI : DAMPINGI;
  assert.equal(s.presetAnak, preset);
  for (const [k, v] of Object.entries(harap)) assert.equal(s[k], v, k);
  const dom = await page.evaluate(() => ({
    preset: document.documentElement.dataset.preset,
    latihan: document.documentElement.dataset.latihan,
    font: document.documentElement.dataset.arabicFont,
    size: document.documentElement.dataset.arabicSize,
    tajwid: document.querySelector('.tajwid-btn.is-active')?.dataset.tajwid,  // 'on' | 'off'
    ujiTampil: !document.getElementById('btn-home-uji').hidden,
  }));
  assert.equal(dom.preset, preset);
  assert.equal(dom.latihan, preset === 'mandiri' ? 'lengkap' : 'sederhana');
  assert.equal(dom.font, harap.arabicFont);
  assert.equal(dom.size, harap.arabicSize);
  assert.equal(dom.tajwid, harap.tajwidColors ? 'on' : 'off');
  assert.equal(dom.ujiTampil, preset === 'mandiri');
}

test('MP-11: tiga pilihan memasang preset yang benar dan bertahan setelah muat ulang', async (t) => {
  for (const [kunci, preset] of [['dampingi', 'dampingi'], ['anak-8', 'mandiri'], ['dewasa', 'mandiri']]) {
    const pilihan = PILIHAN[kunci];
    const page = await bukaApp(t);
    await page.waitForSelector('#pengenalan-modal:not([hidden])');
    assert.equal(await page.locator('#pengenalan-judul').textContent(), 'Untuk siapa?');
    const tombol = page.locator('.pengenalan-pilihan-btn', { hasText: pilihan.label });
    assert.equal(await tombol.count(), 1, pilihan.label);
    assert.match((await tombol.textContent()).replace(/\s+/g, ' '), new RegExp(pilihan.ket));
    await tombol.click();
    // Ketukan langsung memasang preset lalu lanjut ke kartu berikutnya.
    assert.match(await page.locator('#pengenalan-langkah').textContent(), /Langkah 2 dari 3/);
    await periksaPreset(page, preset);
    assert.equal(await page.locator('#pengenalan-judul').textContent(), pilihan.judul);
    await page.click('#btn-pengenalan-lanjut');
    assert.equal(await page.locator('#pengenalan-judul').textContent(), 'Progres tersimpan di perangkat ini');
    await page.click('#btn-pengenalan-lanjut');
    assert.equal(await page.locator('#pengenalan-modal').isVisible(), false);
    // Bertahan setelah muat ulang dan tidak ditanya lagi.
    await page.reload();
    await page.waitForSelector('#workspace:not([hidden])');
    assert.equal(await page.locator('#pengenalan-modal').isVisible(), false);
    await periksaPreset(page, preset);
    assert.equal((await bacaState(page)).pengenalanSelesai, true);
  }
});

test('MP-11: lewati memakai Dampingi seperti sebelumnya', async (t) => {
  const page = await bukaApp(t);
  await page.waitForSelector('#pengenalan-modal:not([hidden])');
  assert.equal(await page.locator('#btn-pengenalan-lewati').isVisible(), true);
  await page.click('#btn-pengenalan-lewati');
  assert.equal(await page.locator('#pengenalan-modal').isVisible(), false);
  const s = await bacaState(page);
  assert.equal(s.pengenalanSelesai, true);
  assert.equal(s.presetAnak, 'dampingi');
  await page.reload();
  await page.waitForSelector('#workspace:not([hidden])');
  assert.equal(await page.locator('#pengenalan-modal').isVisible(), false);
  await periksaPreset(page, 'dampingi');
});

test('MP-11: pengguna lama tidak ditanya dan presetnya tidak berubah', async (t) => {
  const page = await bukaApp(t, {
    pengenalanSelesai: true,
    presetAnak: 'mandiri',
    activeSurahId: 'an-nas',
    mode: 'susun',
    ...MANDIRI,
    progress: { 'an-nas': { 1: { status: 'hafal', tingkat: 0, terakhir: '2026-12-20' } } },
  });
  assert.equal(await page.locator('#pengenalan-modal').isVisible(), false);
  await periksaPreset(page, 'mandiri');
});

test('MP-11: fokus papan ketik, pembaca layar, dan tanda pilihan aktif', async (t) => {
  const page = await bukaApp(t);
  await page.waitForSelector('#pengenalan-modal:not([hidden])');
  const gugus = page.locator('#pengenalan-pilihan');
  assert.equal(await gugus.getAttribute('role'), 'group');
  assert.equal(await gugus.getAttribute('aria-label'), 'Untuk siapa?');
  assert.equal(await gugus.isVisible(), true);

  // Fokus awal ada di tombol pilihan, bukan di latar.
  const fokus = () => page.evaluate(() => ({
    kelas: document.activeElement?.className || '',
    teks: (document.activeElement?.textContent || '').trim().replace(/\s+/g, ' '),
  }));
  assert.match((await fokus()).kelas, /pengenalan-pilihan-btn/);
  assert.match((await fokus()).teks, /Anak 5–7 tahun/);

  // Tab berputar di dalam modal (jebakan fokus) dan tidak keluar ke latar.
  const dalamModal = () => page.evaluate(() => !!document.activeElement?.closest('#pengenalan-modal'));
  for (let i = 0; i < 6; i += 1) {
    await page.keyboard.press('Tab');
    assert.equal(await dalamModal(), true, `Tab ke-${i + 1}`);
  }

  // Pilihan aktif ditandai aria-pressed; setelah memilih Mandiri, tanda pindah.
  assert.equal(await page.locator('.pengenalan-pilihan-btn[data-preset="dampingi"]').getAttribute('aria-pressed'), 'true');
  const mandiri = page.locator('.pengenalan-pilihan-btn', { hasText: 'Dewasa' });
  await mandiri.focus();
  await page.keyboard.press('Enter');
  assert.match(await page.locator('#pengenalan-langkah').textContent(), /Langkah 2 dari 3/);
  assert.equal(await page.locator('#pengenalan-judul').textContent(), 'Dengar, susun, lalu uji');
  assert.match((await fokus()).kelas, /btn-pengenalan-lanjut|btn/, 'fokus pindah ke tombol Lanjut');
  assert.equal((await fokus()).teks, 'Lanjut');

  // Muat ulang, buka ulang lewat Pengaturan > Cara pakai: pilihan aktif ditandai.
  await page.click('#btn-pengenalan-lewati');
  await page.reload();
  await page.waitForSelector('#workspace:not([hidden])');
  await page.click('button[data-view="daftar"]');
  await page.click('#btn-cara-pakai');
  await page.waitForSelector('#pengenalan-modal:not([hidden])');
  assert.equal(await page.locator('#pengenalan-judul').textContent(), 'Untuk siapa?');
  assert.equal(await page.locator('.pengenalan-pilihan-btn[data-preset="dampingi"]').getAttribute('aria-pressed'), 'false');
  for (const nama of ['Anak 8 tahun ke atas', 'Dewasa']) {
    assert.equal(
      await page.locator('.pengenalan-pilihan-btn', { hasText: nama }).getAttribute('aria-pressed'),
      'true',
      nama
    );
  }
  assert.match((await fokus()).teks, /Dewasa|Anak 8 tahun ke atas/, 'fokus awal di pilihan aktif');
});

test('MP-11: kartu panduan utuh di 360x640 tanpa gulir di dalam kartu', async (t) => {
  const page = await bukaApp(t, null, { width: 360, height: 640 });
  await page.waitForSelector('#pengenalan-modal:not([hidden])');
  const ukur = () => page.evaluate(() => {
    const kartu = document.querySelector('#pengenalan-modal .modal-card');
    const tombol = [...document.querySelectorAll('.pengenalan-pilihan-btn')].map((b) => {
      const r = b.getBoundingClientRect();
      return { l: Math.round(r.left), t: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height) };
    });
    return {
      kartu: { scroll: kartu.scrollHeight, client: kartu.clientHeight },
      layar: { scroll: document.documentElement.scrollHeight, lebar: document.documentElement.scrollWidth },
      tombol,
      modal: document.querySelector('#pengenalan-modal').scrollHeight,
      modalClient: document.querySelector('#pengenalan-modal').clientHeight,
    };
  });
  const satu = await ukur();
  assert.equal(satu.tombol.length, 3);
  for (const b of satu.tombol) assert.ok(b.h >= 56, `tinggi tombol ${b.h} < 56`);
  // Satu kolom: ketiganya sejajar kiri dan bertumpuk vertikal.
  assert.equal(new Set(satu.tombol.map((b) => b.l)).size, 1, 'tiga tombol satu kolom');
  assert.ok(satu.tombol[0].t < satu.tombol[1].t && satu.tombol[1].t < satu.tombol[2].t);
  // Utuh tanpa gulir di dalam kartu maupun di modal.
  assert.ok(satu.kartu.scroll <= satu.kartu.client, `kartu gulir ${satu.kartu.scroll} > ${satu.kartu.client}`);
  assert.ok(satu.modal <= satu.modalClient, `modal gulir ${satu.modal} > ${satu.modalClient}`);
  assert.ok(satu.layar.lebar <= 360, `lebar halaman ${satu.layar.lebar} meluber`);
  const bawah = await page.locator('#btn-pengenalan-lewati').boundingBox();
  assert.ok(bawah.y + bawah.height <= 640, 'tombol Lewati masih di dalam layar');

  // Kartu 2 dan 3 juga utuh.
  await page.click('.pengenalan-pilihan-btn[data-preset="mandiri"]');
  const dua = await ukur();
  assert.ok(dua.kartu.scroll <= dua.kartu.client, `kartu 2 gulir ${dua.kartu.scroll} > ${dua.kartu.client}`);
  await page.click('#btn-pengenalan-lanjut');
  const tiga = await ukur();
  assert.ok(tiga.kartu.scroll <= tiga.kartu.client, `kartu 3 gulir ${tiga.kartu.scroll} > ${tiga.kartu.client}`);
  assert.ok(await page.locator('#btn-pengenalan-lanjut').isVisible());
  assert.equal(await page.locator('#btn-pengenalan-lanjut').textContent(), 'Mulai');
});
