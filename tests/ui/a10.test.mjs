// Tes A10: tampilan profil anak — kartu "Siapa yang latihan?" di Pengaturan,
// tombol nama profil di Beranda hanya bila profil lebih dari satu, ganti
// profil (simpan, hentikan audio, akhiri sesi, muat ulang ke Beranda),
// hapus dengan konfirmasi yang menyebut nama, utuh di 360 px.
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const KEY = 'hafalan_juz30_state_v2';
const KUNCI_PROFIL = 'murajaah_profil_v1';
const MIME = {
  '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css',
  '.json': 'application/json', '.svg': 'image/svg+xml', '.mp3': 'audio/mpeg',
};
const AUDIO_MP3 = await readFile(join(ROOT, 'tests/fixtures/audio.mp3'));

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

/** Buka aplikasi dengan isi localStorage tertentu; hanya disemai sekali per tab. */
async function buka(t, isi = {}, ukuran = { width: 360, height: 800 }) {
  const context = await browser.newContext({ viewport: ukuran, serviceWorkers: 'block' });
  const page = await context.newPage();
  page.setDefaultTimeout(12_000);
  const galat = [];
  page.on('pageerror', (e) => galat.push(e.message));
  t.after(async () => {
    await context.close();
    assert.deepEqual(galat, [], 'tanpa galat di halaman');
  });
  await page.route('**/*.mp3', (r) => r.fulfill({ status: 200, contentType: 'audio/mpeg', body: AUDIO_MP3 }));
  await page.addInitScript(([kunci, kunciProfil, data]) => {
    if (sessionStorage.getItem('__seeded__')) return;
    sessionStorage.setItem('__seeded__', '1');
    localStorage.clear();
    for (const [k, v] of Object.entries(data)) localStorage.setItem(k, JSON.stringify(v));
  }, [KEY, KUNCI_PROFIL, isi]);
  await page.goto(url);
  await page.waitForSelector('#workspace:not([hidden])');
  await page.waitForTimeout(250);
  return { page, context };
}

const stateDasar = { pengenalanSelesai: true, mode: 'susun', activeSurahId: 'al-ikhlas' };

async function bukaPengaturan(page) {
  await page.click('.topbar button[data-view="daftar"]');
  await page.waitForFunction(() => document.body.dataset.view === 'daftar');
  await page.waitForSelector('#kartu-profil');
}

test('A10: satu profil — Beranda tanpa tombol profil, kartu Pengaturan berisi "Nama hanya tersimpan di HP ini."', async (t) => {
  const { page } = await buka(t, { [KEY]: stateDasar });
  const chip = await page.evaluate(() => {
    const el = document.getElementById('btn-profil-beranda');
    const r = el.getBoundingClientRect();
    return { hidden: el.hidden, w: r.width, h: r.height, terlihat: el.offsetParent !== null };
  });
  assert.equal(chip.hidden, true, 'tombol profil tersembunyi saat satu profil');
  assert.equal(chip.terlihat, false);
  assert.equal(chip.w, 0, 'tidak memakan ruang di Beranda');

  await bukaPengaturan(page);
  const kartu = await page.evaluate(() => {
    const k = document.getElementById('kartu-profil');
    return {
      judul: k.querySelector('.panel-title').textContent,
      desc: k.querySelector('.profil-desc').textContent.replace(/\s+/g, ' ').trim(),
      baris: [...k.querySelectorAll('.profil-nama-teks')].map((e) => e.textContent),
      tombolHapus: k.querySelectorAll('.profil-btn-hapus').length,
      tambah: document.getElementById('btn-tambah-profil').textContent.trim(),
      tinggiTambah: document.getElementById('btn-tambah-profil').getBoundingClientRect().height,
    };
  });
  assert.equal(kartu.judul, 'Siapa yang latihan?');
  assert.match(kartu.desc, /Nama hanya tersimpan di HP ini\./);
  assert.deepEqual(kartu.baris, ['Utama']);
  assert.equal(kartu.tombolHapus, 0, 'profil utama tidak bisa dihapus');
  assert.equal(kartu.tambah, '+ Tambah anak');
  assert.ok(kartu.tinggiTambah >= 48, `tombol tambah ${kartu.tinggiTambah} px`);
});

test('A10: tambah, ganti nama, pindah, kembali — progres tiap anak terpisah', async (t) => {
  const { page } = await buka(t, {
    [KEY]: stateDasar,
    'hafalan_juz30_state_v2__p1': { ...stateDasar, levelSelesai: ['an-nas:1', 'an-nas:2'] },
  });
  await bukaPengaturan(page);

  // + Tambah anak → form muncul, isi nama
  await page.click('#btn-tambah-profil');
  await page.waitForSelector('.profil-input');
  await page.fill('.profil-input', 'Adik');
  await page.click('.profil-form button[type="submit"]');
  await page.waitForFunction(() =>
    [...document.querySelectorAll('.profil-nama-teks')].some((e) => e.textContent === 'Adik')
  );
  // ganti nama "Utama" jadi "Kakak"
  await page.click('[data-profil="utama"] .profil-aksi .profil-btn:not(.profil-btn-hapus)');
  await page.waitForSelector('.profil-input');
  await page.fill('.profil-input', 'Kakak');
  await page.click('.profil-form button[type="submit"]');
  await page.waitForFunction(() =>
    [...document.querySelectorAll('.profil-nama-teks')].map((e) => e.textContent).join(',') === 'Kakak,Adik'
  );

  // Beranda: tombol nama profil muncul, teks nama aktif
  await page.click('.topbar .btn-ke-rak');
  await page.waitForFunction(() => document.body.dataset.view === 'rak');
  const chip = await page.evaluate(() => {
    const el = document.getElementById('btn-profil-beranda');
    return { hidden: el.hidden, teks: el.textContent, tinggi: el.getBoundingClientRect().height,
      info: document.getElementById('rak-info').textContent };
  });
  assert.equal(chip.hidden, false, 'tombol nama tampil saat dua profil');
  assert.equal(chip.teks, 'Kakak');
  assert.ok(chip.tinggi >= 44, `tombol nama ${chip.tinggi} px`);
  assert.match(chip.info, /^0 ayat selesai/);

  // Pindah ke Adik: tombol nama → kartu profil → ketuk nama Adik → muat ulang ke Beranda
  await page.click('#btn-profil-beranda');
  await page.waitForFunction(() => document.body.dataset.view === 'daftar');
  await page.click('[data-profil="p1"] .profil-nama');
  await page.waitForFunction(() => document.body.dataset.view === 'rak');
  await page.waitForSelector('#workspace:not([hidden])');
  await page.waitForFunction(() => document.getElementById('btn-profil-beranda').textContent === 'Adik');
  const infoAdik = await page.textContent('#rak-info');
  assert.match(infoAdik, /^2 ayat selesai/, 'Adik punya progresnya sendiri');
  const aktif = await page.evaluate((k) => JSON.parse(localStorage.getItem(k)).aktif, KUNCI_PROFIL);
  assert.equal(aktif, 'p1');

  // Kembali ke Kakak: progres Kakak muncul lagi
  await page.click('#btn-profil-beranda');
  await page.waitForFunction(() => document.body.dataset.view === 'daftar');
  await page.click('[data-profil="utama"] .profil-nama');
  await page.waitForFunction(() => document.body.dataset.view === 'rak');
  await page.waitForFunction(() => document.getElementById('btn-profil-beranda').textContent === 'Kakak');
  const infoKakak = await page.textContent('#rak-info');
  assert.match(infoKakak, /^0 ayat selesai/, 'Kakak tidak ikut progres Adik');
  const kunciAdik = await page.evaluate((k) => JSON.parse(localStorage.getItem(`${k}__p1`)).levelSelesai, KEY);
  assert.deepEqual(kunciAdik, ['an-nas:1', 'an-nas:2'], 'progres Adik tetap tersimpan');
});

test('A10: hapus dengan konfirmasi menyebut nama dan akibatnya; batal aman', async (t) => {
  const kakak = { id: 'p1', nama: 'Kakak' };
  const { page } = await buka(t, {
    [KEY]: stateDasar,
    [KUNCI_PROFIL]: { aktif: 'utama', daftar: [{ id: 'utama', nama: 'Utama' }, kakak] },
    'hafalan_juz30_state_v2__p1': { ...stateDasar, levelSelesai: ['an-nas:1'] },
  });
  await bukaPengaturan(page);

  await page.click('[data-profil="p1"] .profil-btn-hapus');
  const tanya = await page.textContent('.profil-konfirmasi-teks');
  assert.match(tanya, /Hapus Kakak\?/);
  assert.match(tanya, /Progres latihan Kakak di HP ini ikut terhapus/);

  // Batal: daftar dan data tetap
  await page.click('.profil-konfirmasi .profil-btn:not(.profil-btn-hapus)');
  const setelahBatal = await page.evaluate((k) => ({
    nama: [...document.querySelectorAll('.profil-nama-teks')].map((e) => e.textContent),
    konfirmasi: document.querySelectorAll('.profil-konfirmasi').length,
    kunciAnak: localStorage.getItem(`${k}__p1`) !== null,
  }), KEY);
  assert.deepEqual(setelahBatal.nama, ['Utama', 'Kakak']);
  assert.equal(setelahBatal.konfirmasi, 0);
  assert.equal(setelahBatal.kunciAnak, true, 'batal hapus tidak menyentuh data anak');

  // Ya, hapus: profil dan kunci state anak hilang
  await page.click('[data-profil="p1"] .profil-btn-hapus');
  await page.click('.profil-konfirmasi .profil-btn-hapus');
  await page.waitForFunction(() => document.querySelectorAll('.profil-baris').length === 1);
  const sesudahHapus = await page.evaluate((k) => ({
    nama: [...document.querySelectorAll('.profil-nama-teks')].map((e) => e.textContent),
    kunciAnak: localStorage.getItem(`${k}__p1`),
    kunciUtama: localStorage.getItem(k) !== null,
  }), KEY);
  assert.deepEqual(sesudahHapus.nama, ['Utama']);
  assert.equal(sesudahHapus.kunciAnak, null, 'data anak ikut terhapus');
  assert.equal(sesudahHapus.kunciUtama, true, 'data utama aman');
});

test('A10: utuh di 360 px — tanpa gulir menyamping, tombol minimal 48 px, teks minimal 12 px', async (t) => {
  const { page } = await buka(t, {
    [KEY]: stateDasar,
    'hafalan_juz30_state_v2__p1': stateDasar,
    [KUNCI_PROFIL]: {
      aktif: 'p1',
      daftar: [{ id: 'utama', nama: 'Kakak' }, { id: 'p1', nama: 'Adik' }],
    },
  }, { width: 360, height: 800 });

  const beranda = await page.evaluate(() => {
    const chip = document.getElementById('btn-profil-beranda').getBoundingClientRect();
    return {
      gulir: document.documentElement.scrollWidth - window.innerWidth,
      chipTinggi: chip.height,
      chipLebar: chip.width,
      chipKanan: chip.right,
    };
  });
  assert.equal(beranda.gulir, 0, 'Beranda tanpa gulir menyamping');
  assert.ok(beranda.chipTinggi >= 44);
  assert.ok(beranda.chipKanan <= 360);

  await bukaPengaturan(page);
  await page.click('[data-profil="p1"] .profil-btn-hapus'); // tampilkan konfirmasi terpanjang
  const ukur = await page.evaluate(() => {
    const kecil = [];
    const teksKecil = [];
    for (const el of document.querySelectorAll('#kartu-profil button, #kartu-profil input')) {
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) continue;
      if (r.height < 48) kecil.push(`${el.textContent.trim() || el.className} ${r.height.toFixed(1)}px`);
    }
    const jalan = document.createTreeWalker(document.getElementById('kartu-profil'), NodeFilter.SHOW_TEXT);
    while (jalan.nextNode()) {
      const teks = jalan.currentNode.textContent.trim();
      if (!teks) continue;
      const el = jalan.currentNode.parentElement;
      const ukuran = parseFloat(getComputedStyle(el).fontSize);
      if (ukuran < 12) teksKecil.push(`${teks.slice(0, 20)} ${ukuran}px`);
    }
    return {
      gulir: document.documentElement.scrollWidth - window.innerWidth,
      kecil,
      teksKecil,
      kartuKanan: document.getElementById('kartu-profil').getBoundingClientRect().right,
      baris: document.querySelectorAll('.profil-baris').length,
    };
  });
  assert.equal(ukur.gulir, 0, 'Pengaturan tanpa gulir menyamping');
  assert.deepEqual(ukur.kecil, [], 'tombol/input minimal 48 px');
  assert.deepEqual(ukur.teksKecil, [], 'teks minimal 12 px');
  assert.ok(ukur.kartuKanan <= 360);
  assert.equal(ukur.baris, 2);
});
