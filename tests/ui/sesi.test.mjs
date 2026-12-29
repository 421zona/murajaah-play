// Tes alur sesi muraja'ah dan halaman mushaf di browser sungguhan. Jalankan: npm ci && npm run test:ui
// Memakai Chrome yang terpasang; CHROME_PATH bisa menunjuk browser lain.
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
const LAMA = { status: 'hafal', tingkat: 0, terakhir: '2020-01-01' };
const ULANG = { status: 'ulang' };
const hariLokal = () => {
  const d = new Date();
  const dua = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${dua(d.getMonth() + 1)}-${dua(d.getDate())}`;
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

/** Buka aplikasi seukuran HP dengan progres An-Nas tertentu; gagal bila ada galat di halaman. */
async function buka(t, anNas, state = {}) {
  const context = await browser.newContext({ viewport: { width: 390, height: 780 } });
  const page = await context.newPage();
  page.setDefaultTimeout(10_000);
  const galat = [];
  page.on('pageerror', (e) => galat.push(e.message));
  t.after(async () => {
    await context.close();
    assert.deepEqual(galat, []);
  });
  await page.addInitScript(([k, s]) => {
    // Semai sekali per tab; muat ulang harus membaca state yang disimpan aplikasi.
    if (sessionStorage.getItem('__seeded__')) return;
    sessionStorage.setItem('__seeded__', '1');
    localStorage.setItem(k, JSON.stringify(s));
  }, [
    KEY,
    {
      activeSurahId: 'an-nas',
      mode: 'baca',
      progress: { 'an-nas': anNas },
      pengenalanSelesai: true,
      ...state,
    },
  ]);
  await page.goto(url);
  await page.waitForSelector('#workspace:not([hidden])');
  // Tes sesi fokus pada latihan; buka rak Juz 30 seperti pengguna yang baru
  // mengetuk kartu Juz 30 di Beranda.
  await page.click('.juz-kartu[data-juz="30"]');
  await page.waitForSelector('#juz-inline:not([hidden])');
  return {
    page,
    tampil: (s) => page.locator(s).isVisible(),
    lanjut: () => page.click('#btn-lanjut'),
    mulai: () => page.click('#btn-mulai-murajaah'),
    jawab: async (...jawaban) => {
      for (const j of jawaban) {
        await page.click('#btn-sesi-lihat');
        await page.click(`#btn-sesi-${j}`);
      }
    },
    kartu: async () =>
      (await page.locator('#kartu-murajaah').isVisible())
        ? page.textContent('#kartu-murajaah-jumlah')
        : null,
    simpanan: () => page.evaluate((k) => JSON.parse(localStorage.getItem(k)), KEY),
  };
}

test('kartu di rak mengikuti perubahan status ayat', async (t) => {
  const a = await buka(t, {});
  assert.equal(await a.kartu(), null);
  await a.lanjut();
  await a.page.click('#btn-mark-ulang');
  await a.page.click('.btn-ke-rak');
  assert.equal(await a.kartu(), '1 ayat menunggu diulang');
  await a.lanjut();
  await a.page.click('#btn-mark-hafal');
  await a.page.click('.btn-ke-rak');
  assert.equal(await a.kartu(), null);
});

test('sesi menyimpan jawaban dan mode semula', async (t) => {
  const a = await buka(t, { 1: LAMA, 2: ULANG });
  await a.mulai();
  assert.equal((await a.simpanan()).mode, 'baca', 'mode uji sementara tidak boleh tersimpan');
  await a.jawab('ingat', 'lupa'); // ayat 2 (lupa) didahulukan, lalu ayat 1
  assert.equal(await a.kartu(), 'Selesai! 1 dari 2 ayat diingat. 1 ayat menunggu diulang');
  const s = await a.simpanan();
  assert.equal(s.progress['an-nas'][2].status, 'hafal');
  assert.equal(s.progress['an-nas'][1].status, 'ulang');
  assert.deepEqual(s.levelSelesai, ['an-nas:2']);
  assert.equal(s.mode, 'baca');
});

test('mode fokus menutup kontrol lain dan pintasan papan ketik', async (t) => {
  const a = await buka(t, { 1: ULANG, 2: ULANG });
  await a.mulai();
  for (const s of ['.topbar', '.mode-bar', '.assessment-row', '#btn-next-ayah', '#side-panel', '#rak-mushaf']) {
    assert.equal(await a.tampil(s), false, `${s} masih terlihat`);
  }
  await a.page.keyboard.press('ArrowRight');
  await a.page.keyboard.press('ArrowLeft');
  assert.equal(await a.page.textContent('#bar-sesi-info'), "Muraja'ah 1 dari 2");
  await a.page.click('#btn-sesi-keluar');
  assert.equal(await a.tampil('#bar-sesi'), false);
  assert.equal(await a.kartu(), '2 ayat menunggu diulang');
});

test('mode Uji menutup ayat lagi setelah Keluar maupun Selesai', async (t) => {
  for (const cara of ['keluar', 'selesai']) {
    const a = await buka(t, { 1: ULANG }, { mode: 'uji' });
    await a.mulai();
    if (cara === 'selesai') await a.jawab('ingat');
    else {
      await a.page.click('#btn-sesi-lihat');
      await a.page.click('#btn-sesi-keluar');
    }
    await a.lanjut();
    assert.equal(await a.tampil('#uji-cover'), true, cara);
  }
});

test('ucapan surah selesai hanya bila semua ayat hafal di akhir sesi', async (t) => {
  const ayat = { 1: LAMA, 2: LAMA, 3: LAMA, 4: LAMA, 5: LAMA, 6: ULANG };
  const gagal = await buka(t, ayat);
  await gagal.mulai();
  await gagal.jawab('ingat', 'lupa', 'lupa', 'lupa', 'lupa', 'lupa');
  assert.equal(await gagal.tampil('#celebration-modal'), false);

  const tuntas = await buka(t, ayat);
  await tuntas.mulai();
  await tuntas.jawab('ingat', 'ingat', 'ingat', 'ingat', 'ingat', 'ingat');
  assert.equal(await tuntas.tampil('#celebration-modal'), true);
});

test('ringkasan sesi lama hilang setelah impor dan setelah reset', async (t) => {
  const impor = await buka(t, { 1: ULANG });
  await impor.mulai();
  await impor.jawab('ingat');
  assert.match(await impor.kartu(), /^Selesai!/);
  await impor.page.setInputFiles('#input-import-progress', {
    name: 'cadangan.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify({ progres: { 'an-nas': { 2: ULANG } } })),
  });
  await impor.page.waitForFunction(
    () => document.querySelector('#kartu-murajaah-jumlah').textContent === '1 ayat menunggu diulang'
  );

  const reset = await buka(t, { 1: ULANG });
  await reset.mulai();
  await reset.jawab('ingat');
  await reset.page.click('button[data-view="daftar"]');
  await reset.page.click('#btn-reset-progress');
  await reset.page.waitForTimeout(450); // ketukan ganda sengaja diabaikan
  await reset.page.click('#btn-reset-confirm');
  await reset.page.click('.btn-ke-rak');
  assert.equal(await reset.kartu(), null);
});

/** Susun ayat aktif dengan urutan yang benar menurut dataset. */
async function susunAyat(page, surahId, index, { dari = 0, sampai = Infinity } = {}) {
  const potongan = await page.evaluate(async ([id, i]) => {
    const data = await (await fetch('./data/juz30-ramah-anak.json')).json();
    return data.surah.find((s) => s.id === id).ayat[i].potongan.map((p) => p.arab);
  }, [surahId, index]);
  for (const kata of potongan.slice(dari, sampai)) {
    const opsi = page.locator('.option-word-btn:enabled');
    await page.waitForTimeout(450); // jeda wajar; ketukan ganda di titik sama sengaja diabaikan
    await opsi.nth((await opsi.allTextContents()).indexOf(kata)).click();
  }
}

test('ayat yang selesai disusun pindah ke halaman mushaf dan tetap tersimpan', async (t) => {
  const a = await buka(t, {}, { mode: 'susun' });
  await a.lanjut();
  assert.equal(await a.page.locator('.halaman-teks').count(), 0);
  await susunAyat(a.page, 'an-nas', 0);
  await a.page.waitForFunction(() => !document.querySelector('.ayat-terbang'));
  assert.equal(await a.tampil('.assembly-box'), false, 'ayat harus pindah, bukan tersalin');

  const arab = await a.page.evaluate(async () => {
    const data = await (await fetch('./data/juz30-ramah-anak.json')).json();
    return data.surah.find((s) => s.id === 'an-nas').ayat[0].arab;
  });
  assert.deepEqual(await a.page.locator('.halaman-teks').allTextContents(), [arab]);
  assert.deepEqual((await a.simpanan()).levelSelesai, ['an-nas:1']);

  await a.page.click('#btn-game-peek'); // Lanjut Ayat Berikutnya
  assert.equal(await a.page.locator('.halaman-kosong').count(), 1);
  assert.equal(await a.tampil('.assembly-box'), true);
  await a.page.click('.mode-btn[data-mode="baca"]');
  assert.equal(await a.tampil('#halaman-mushaf'), false);
});

/** Ketuk satu opsi yang salah pada posisi tertentu (satu ketukan, bukan ketuk ganda). */
async function ketukSalah(page, surahId, index, langkah = 0) {
  const target = await page.evaluate(async ([id, i, k]) => {
    const data = await (await fetch('./data/juz30-ramah-anak.json')).json();
    const benar = data.surah.find((s) => s.id === id).ayat[i].potongan[k].arab;
    return [...document.querySelectorAll('.option-word-btn:enabled')].findIndex((b) => b.textContent !== benar);
  }, [surahId, index, langkah]);
  await page.waitForTimeout(450);
  await page.locator('.option-word-btn:enabled').nth(target).click();
}

test('susun tanpa salah: pesan "Selesai disusun, besok kita uji" dan ayat jadi hafal', async (t) => {
  const a = await buka(t, {}, { mode: 'susun' });
  await a.lanjut();
  await susunAyat(a.page, 'an-nas', 0);
  await a.page.waitForFunction(() => !document.querySelector('.ayat-terbang'));
  assert.equal((await a.page.textContent('#game-feedback-text')).trim(), 'Selesai disusun, besok kita uji');
  const s = await a.simpanan();
  assert.equal(s.progress['an-nas']['1'].status, 'hafal');
  assert.deepEqual(s.levelSelesai, ['an-nas:1']);
});

test('susun dengan satu kesalahan: perlu diulang, halaman mushaf tetap terisi', async (t) => {
  const a = await buka(t, {}, { mode: 'susun' });
  await a.lanjut();
  await ketukSalah(a.page, 'an-nas', 0, 0);
  assert.equal(await a.page.textContent('#lives-text'), '2/3');
  await susunAyat(a.page, 'an-nas', 0);
  await a.page.waitForFunction(() => !document.querySelector('.ayat-terbang'));

  assert.match((await a.page.textContent('#game-feedback-text')).trim(), /sudah tercatat.*1 kesalahan.*ulang lagi/);
  const s = await a.simpanan();
  assert.equal(s.progress['an-nas']['1'].status, 'ulang', 'bukan hafal');
  assert.deepEqual(s.levelSelesai, ['an-nas:1'], 'level tetap tercatat selesai');
  assert.equal(await a.page.locator('.halaman-teks').count(), 1, 'halaman mushaf tetap terisi');
  assert.match(await a.page.textContent('#halaman-info'), /An-Nas · 1\/6 ayat/);
});

test('ayat terakhir disusun dengan kesalahan: surah tetap bisa selesai', async (t) => {
  const a = await buka(t, { 1: LAMA, 2: LAMA, 3: LAMA, 4: LAMA, 5: LAMA }, {
    mode: 'susun', activeAyahIndex: 5, ayatTerakhir: { surahId: 'an-nas', nomor: 6, index: 5 },
  });
  await a.lanjut();
  await ketukSalah(a.page, 'an-nas', 5, 0);
  await susunAyat(a.page, 'an-nas', 5);
  await a.page.waitForSelector('#celebration-modal:not([hidden])');
  assert.equal(await a.page.locator('.halaman-teks').count(), 6);
  assert.match(await a.page.textContent('#halaman-info'), /selesai ditulis/);
  const s = await a.simpanan();
  assert.equal(s.progress['an-nas']['6'].status, 'ulang');
});

test('ayat yang sudah hafal tetap hafal walau disusun dengan kesalahan', async (t) => {
  const a = await buka(t, { 1: LAMA }, { mode: 'susun', activeAyahIndex: 0 });
  await a.lanjut();
  // Ayat 1 sudah hafal, jadi aplikasi membuka ayat berikutnya; kembali ke ayat 1 dulu.
  await a.page.waitForTimeout(450);
  await a.page.click('#btn-prev-ayah');
  await a.page.waitForTimeout(450);
  assert.match(await a.page.textContent('#ayah-position'), /Ayat 1\/6/);
  await ketukSalah(a.page, 'an-nas', 0, 0);
  await susunAyat(a.page, 'an-nas', 0);
  await a.page.waitForFunction(() => !document.querySelector('.ayat-terbang'));
  const s = await a.simpanan();
  assert.equal(s.progress['an-nas']['1'].status, 'hafal', 'tidak turun status');
  assert.match((await a.page.textContent('#game-feedback-text')).trim(), /tetap hafal/);
});

test('"Mulai ulang susunan" tidak menghapus hitungan kesalahan hari ini', async (t) => {
  const a = await buka(t, {}, { mode: 'susun' });
  await a.lanjut();
  await ketukSalah(a.page, 'an-nas', 0, 0);
  assert.equal(await a.page.textContent('#lives-text'), '2/3');

  await a.page.click('#btn-restart-level');
  await a.page.waitForTimeout(450);
  assert.equal(await a.page.textContent('#lives-text'), '3/3', 'nyawa pulih, tetapi…');
  assert.equal('an-nas:1' in (await a.simpanan()).susunTertunda, false, 'susunan tertunda dibuang');

  await susunAyat(a.page, 'an-nas', 0);
  await a.page.waitForFunction(() => !document.querySelector('.ayat-terbang'));
  assert.equal(
    (await a.page.textContent('#game-feedback-text')).trim(),
    'Ayat ini sudah tercatat. Ada 1 kesalahan, jadi nanti kita ulang lagi.',
    '…kesalahan hari ini tetap terhitung'
  );
  const s = await a.simpanan();
  assert.equal(s.progress['an-nas']['1'].status, 'ulang', 'tidak naik jadi hafal');
  assert.deepEqual(s.salahHariIni['an-nas:1'], { tanggal: hariLokal(), jumlah: 1 });
});

test('"Ulangi ayat" setelah selesai tetap menghitung kesalahan hari ini', async (t) => {
  const a = await buka(t, {}, { mode: 'susun' });
  await a.lanjut();
  await ketukSalah(a.page, 'an-nas', 0, 0);
  await susunAyat(a.page, 'an-nas', 0);
  await a.page.waitForFunction(
    () =>
      !document.querySelector('.ayat-terbang') &&
      document.getElementById('btn-game-retry').textContent === 'Ulangi ayat'
  );

  await a.page.click('#btn-game-retry');
  await a.page.waitForTimeout(450);
  await susunAyat(a.page, 'an-nas', 0);
  await a.page.waitForFunction(() => !document.querySelector('.ayat-terbang'));

  assert.equal(
    (await a.page.textContent('#game-feedback-text')).trim(),
    'Ayat ini sudah tercatat. Ada 1 kesalahan, jadi nanti kita ulang lagi.'
  );
  const s = await a.simpanan();
  assert.equal(s.progress['an-nas']['1'].status, 'ulang');
  assert.deepEqual(s.salahHariIni['an-nas:1'], { tanggal: hariLokal(), jumlah: 1 });
});

test('catatan salah hari ini bertahan setelah halaman dimuat ulang', async (t) => {
  const a = await buka(t, { 1: ULANG }, {
    mode: 'susun',
    salahHariIni: { 'an-nas:1': { tanggal: hariLokal(), jumlah: 1 } },
  });
  await a.lanjut();
  assert.equal(await a.page.textContent('#lives-text'), '3/3', 'permainan bersih…');
  await susunAyat(a.page, 'an-nas', 0);
  await a.page.waitForFunction(() => !document.querySelector('.ayat-terbang'));

  assert.equal(
    (await a.page.textContent('#game-feedback-text')).trim(),
    'Ayat ini sudah tercatat. Ada 1 kesalahan, jadi nanti kita ulang lagi.',
    '…tetapi ayat pernah salah hari ini'
  );
  const s = await a.simpanan();
  assert.equal(s.progress['an-nas']['1'].status, 'ulang');
});

test('jawaban "Ingat" di sesi ulang menghapus catatan salah hari ini', async (t) => {
  const a = await buka(t, { 1: ULANG }, {
    salahHariIni: { 'an-nas:1': { tanggal: hariLokal(), jumlah: 2 } },
  });
  await a.mulai();
  await a.jawab('ingat');
  const s = await a.simpanan();
  assert.equal(s.progress['an-nas']['1'].status, 'hafal');
  assert.equal('an-nas:1' in s.salahHariIni, false, 'catatan salah hari ini dihapus');
});

test('ayat terakhir melengkapi halaman lalu memunculkan ucapan surah selesai', async (t) => {
  const a = await buka(t, { 1: LAMA, 2: LAMA, 3: LAMA, 4: LAMA, 5: LAMA }, {
    mode: 'susun', activeAyahIndex: 5, ayatTerakhir: { surahId: 'an-nas', nomor: 6, index: 5 },
  });
  await a.lanjut();
  await susunAyat(a.page, 'an-nas', 5);
  await a.page.waitForSelector('#celebration-modal:not([hidden])');
  assert.equal(await a.page.locator('.halaman-teks').count(), 6);
  assert.match(await a.page.textContent('#halaman-info'), /selesai ditulis/);
});

test('surah panjang langsung terbuka di ayat aktif', async (t) => {
  const level = [1, 2, 3, 4, 5, 6].map((n) => `al-bayyinah:${n}`);
  const a = await buka(t, {}, {
    mode: 'susun', activeSurahId: 'al-bayyinah', activeAyahIndex: 6,
    ayatTerakhir: { surahId: 'al-bayyinah', nomor: 7, index: 6 }, levelSelesai: level,
  });
  await a.lanjut();
  await a.page.waitForFunction(() => {
    const kotak = document.querySelector('#halaman-gulir').getBoundingClientRect();
    const slot = document.querySelector('.is-aktif .halaman-kosong').getBoundingClientRect();
    return slot.top >= kotak.top && slot.bottom <= kotak.bottom;
  });
});

/** Dua ketukan cepat di titik yang sama, seperti jari yang mengetuk ganda. */
async function ketukGanda(page, locator) {
  await page.waitForTimeout(450);
  await locator.scrollIntoViewIfNeeded();
  const b = await locator.boundingBox();
  const [x, y] = [b.x + b.width / 2, b.y + b.height / 2];
  await page.mouse.click(x, y);
  await page.waitForTimeout(60);
  await page.mouse.click(x, y);
}

test('ketukan ganda tidak dihitung sebagai jawaban', async (t) => {
  const a = await buka(t, {}, { mode: 'susun' });
  await a.lanjut();
  // Jawaban salah yang terketuk ganda hanya mengurangi satu nyawa.
  const salah = await a.page.evaluate(async () => {
    const data = await (await fetch('./data/juz30-ramah-anak.json')).json();
    const benar = data.surah.find((s) => s.id === 'an-nas').ayat[0].potongan[0].arab;
    return [...document.querySelectorAll('.option-word-btn')].findIndex((b) => b.textContent !== benar);
  });
  await ketukGanda(a.page, a.page.locator('.option-word-btn').nth(salah));
  assert.equal(await a.page.textContent('#lives-text'), '2/3');

  // "Lanjut" yang terketuk ganda tidak menjawab ayat berikutnya. Satu opsi
  // ditaruh tepat di bawah jari supaya hasilnya tidak bergantung pada acakan.
  await susunAyat(a.page, 'an-nas', 0);
  await a.page.waitForTimeout(450);
  const b = await a.page.locator('#btn-game-peek').boundingBox();
  const [x, y] = [b.x + b.width / 2, b.y + b.height / 2];
  await a.page.mouse.click(x, y);
  await a.page.evaluate(([px, py]) => {
    const opsi = document.querySelector('.option-word-btn');
    Object.assign(opsi.style, { position: 'fixed', left: `${px - 40}px`, top: `${py - 30}px`, zIndex: 99 });
  }, [x, y]);
  await a.page.mouse.click(x, y);
  assert.match(await a.page.textContent('#ayah-position'), /Ayat 2/);
  assert.equal(await a.page.textContent('#lives-text'), '3/3');
  assert.equal(await a.page.locator('.placed-word').count(), 0);
});

test('kata salah diredupkan dan terkunci sampai kata benar terpasang, tombol lain tidak bergeser', async (t) => {
  const a = await buka(t, {}, { mode: 'susun' });
  await a.lanjut();
  const potret = () =>
    a.page.evaluate(() => {
      const semua = [...document.querySelectorAll('.option-word-btn')];
      return {
        posisi: semua.map((b) => {
          const r = b.getBoundingClientRect();
          return [Math.round(r.x), Math.round(r.y), Math.round(r.width), Math.round(r.height)];
        }),
        salah: semua
          .filter((b) => b.classList.contains('is-redup'))
          .map((b) => ({ disabled: b.disabled, opacity: parseFloat(getComputedStyle(b).opacity) })),
        redupTanpaDisabled: semua.filter((b) => b.classList.contains('is-redup') && !b.disabled).length,
      };
    });
  const awal = await potret();

  await ketukSalah(a.page, 'an-nas', 0, 0);
  await a.page.waitForTimeout(400); // biar animasi goyang selesai sebelum mengukur posisi
  const sesudahSalah = await potret();
  assert.equal(sesudahSalah.salah.length, 1, 'satu kata diredupkan');
  assert.equal(sesudahSalah.salah[0].disabled, true, 'dan tidak bisa diketuk');
  assert.equal(sesudahSalah.redupTanpaDisabled, 0);
  assert.ok(sesudahSalah.salah[0].opacity <= 0.45, `redup, opacity ${sesudahSalah.salah[0].opacity}`);
  assert.deepEqual(sesudahSalah.posisi, awal.posisi, 'posisi semua tombol tidak bergeser');
  assert.equal(await a.page.textContent('#lives-text'), '2/3');

  // Mengetuk kata yang terkunci tidak mengurangi nyawa lagi.
  await a.page.waitForTimeout(450);
  const pusat = await a.page.evaluate(() => {
    const r = document.querySelector('.option-word-btn.is-redup').getBoundingClientRect();
    return [r.x + r.width / 2, r.y + r.height / 2];
  });
  await a.page.mouse.click(pusat[0], pusat[1]);
  await a.page.waitForTimeout(450);
  assert.equal(await a.page.textContent('#lives-text'), '2/3', 'kata terkunci tidak menghitung salah');

  // Kata benar terpasang -> kata tadi aktif (tidak redup) lagi, posisi tetap.
  await susunAyat(a.page, 'an-nas', 0, { dari: 0, sampai: 1 });
  const setelahBenar = await potret();
  assert.equal(setelahBenar.salah.length, 0, 'kata aktif lagi setelah kata benar terpasang');
  assert.ok(setelahBenar.posisi.length > 0);
  assert.equal(await a.page.locator('.placed-word').count(), 1);
});

test('nyawa dan susunan tersimpan saat pindah ayat lalu kembali', async (t) => {
  const a = await buka(t, {}, { mode: 'susun' });
  await a.lanjut();
  await ketukSalah(a.page, 'an-nas', 0, 0);
  await susunAyat(a.page, 'an-nas', 0, { dari: 0, sampai: 1 });
  assert.equal(await a.page.textContent('#lives-text'), '2/3');
  assert.equal(await a.page.locator('.placed-word').count(), 1);
  assert.deepEqual((await a.simpanan()).susunTertunda['an-nas:1'], {
    placedCount: 1,
    lives: 2,
    kesalahan: 1,
    wrongArab: null,
  });

  await a.page.waitForTimeout(450);
  await a.page.click('#btn-next-ayah');
  await a.page.waitForTimeout(450);
  assert.equal(await a.page.textContent('#ayah-position'), 'Ayat 2/6');
  assert.equal(await a.page.textContent('#lives-text'), '3/3', 'ayat baru mulai segar');
  assert.equal(await a.page.locator('.placed-word').count(), 0);

  await a.page.waitForTimeout(450);
  await a.page.click('#btn-prev-ayah');
  await a.page.waitForTimeout(450);
  assert.equal(await a.page.textContent('#ayah-position'), 'Ayat 1/6');
  assert.equal(await a.page.textContent('#lives-text'), '2/3', 'nyawa tersimpan');
  assert.equal(await a.page.locator('.placed-word').count(), 1, 'kata terpasang tetap ada');
  assert.match(await a.page.textContent('#game-feedback-text'), /Lanjutkan susunan/);

  // Lanjutkan tanpa salah lagi: kesalahan hari ini tetap berlaku.
  await susunAyat(a.page, 'an-nas', 0, { dari: 1 });
  await a.page.waitForFunction(() => !document.querySelector('.ayat-terbang'));
  assert.equal(
    (await a.page.textContent('#game-feedback-text')).trim(),
    'Ayat ini sudah tercatat. Ada 1 kesalahan, jadi nanti kita ulang lagi.'
  );
  const s = await a.simpanan();
  assert.equal(s.progress['an-nas']['1'].status, 'ulang');
  assert.equal('an-nas:1' in s.susunTertunda, false, 'simpanan dibuang setelah ayat selesai');
});

test('nyawa dan susunan tetap ada setelah pindah mode, ke Beranda, dan muat ulang', async (t) => {
  const a = await buka(t, {}, { mode: 'susun' });
  await a.lanjut();
  await ketukSalah(a.page, 'an-nas', 0, 0);
  await susunAyat(a.page, 'an-nas', 0, { dari: 0, sampai: 1 });

  // Pindah mode: Baca lalu kembali ke Susun.
  await a.page.waitForTimeout(450);
  await a.page.click('.mode-btn[data-mode="baca"]');
  await a.page.waitForTimeout(450);
  await a.page.click('.mode-btn[data-mode="susun"]');
  await a.page.waitForTimeout(450);
  assert.equal(await a.page.textContent('#lives-text'), '2/3');
  assert.equal(await a.page.locator('.placed-word').count(), 1);

  // Ke Beranda lalu lanjut lagi.
  await a.page.click('.btn-ke-rak');
  await a.page.waitForSelector('#rak-mushaf:not([hidden])');
  await a.page.waitForTimeout(450);
  await a.lanjut();
  await a.page.waitForTimeout(450);
  assert.equal(await a.page.textContent('#ayah-position'), 'Ayat 1/6');
  assert.equal(await a.page.textContent('#lives-text'), '2/3');
  assert.equal(await a.page.locator('.placed-word').count(), 1);

  // Muat ulang halaman: state dipulihkan dari localStorage.
  await a.page.reload();
  await a.page.waitForSelector('#workspace:not([hidden])');
  await a.page.click('.juz-kartu[data-juz="30"]');
  await a.page.waitForSelector('#juz-inline:not([hidden])');
  await a.lanjut();
  await a.page.waitForTimeout(450);
  assert.equal(await a.page.textContent('#ayah-position'), 'Ayat 1/6');
  assert.equal(await a.page.textContent('#lives-text'), '2/3', 'nyawa bertahan setelah reload');
  assert.equal(await a.page.locator('.placed-word').count(), 1);
});

test('nyawa 0 bertahan sampai ditekan ulang; menekan ulang mengembalikan 3', async (t) => {
  const a = await buka(t, {}, { mode: 'susun' });
  await a.lanjut();
  for (let ke = 1; ke <= 3; ke++) {
    await ketukSalah(a.page, 'an-nas', 0, 0);
    assert.equal(await a.page.textContent('#lives-text'), `${3 - ke}/3`);
  }
  assert.equal(await a.page.locator('#btn-game-retry').textContent(), 'Coba Lagi');

  await a.page.waitForTimeout(450);
  await a.page.click('#btn-next-ayah');
  await a.page.waitForTimeout(450);
  assert.equal(await a.page.textContent('#lives-text'), '3/3', 'ayat lain mulai segar');
  await a.page.waitForTimeout(450);
  await a.page.click('#btn-prev-ayah');
  await a.page.waitForTimeout(450);
  assert.equal(await a.page.textContent('#lives-text'), '0/3', 'nyawa belum kembali sendiri');
  assert.equal(await a.page.locator('#btn-game-retry').textContent(), 'Coba Lagi');

  await a.page.click('#btn-game-retry');
  await a.page.waitForTimeout(450);
  assert.equal(await a.page.textContent('#lives-text'), '3/3', 'ditekan ulang -> 3');
  assert.equal(await a.page.locator('.placed-word').count(), 0);
  assert.equal('an-nas:1' in (await a.simpanan()).susunTertunda, false);
});

test('ukuran huruf Arab berlaku untuk halaman mushaf dan kartu kata', async (t) => {
  const a = await buka(t, {}, { mode: 'susun', levelSelesai: ['an-nas:1'] });
  await a.lanjut();
  const ukuran = () => a.page.evaluate(() =>
    ['.halaman-isi', '.halaman-bismillah', '.option-word-btn'].map((s) =>
      parseFloat(getComputedStyle(document.querySelector(s)).fontSize)));
  const hasil = [];
  for (const size of ['sm', 'md', 'lg']) {
    await a.page.evaluate((z) => document.querySelector(`.size-btn[data-size="${z}"]`).click(), size);
    hasil.push(await ukuran());
  }
  for (const i of [0, 1, 2]) {
    assert.ok(hasil[0][i] < hasil[1][i] && hasil[1][i] < hasil[2][i], JSON.stringify(hasil));
  }
});

test('ketukan ganda pada tombol reset tidak menghapus progres', async (t) => {
  const a = await buka(t, { 1: LAMA });
  await a.page.click('button[data-view="daftar"]');
  await ketukGanda(a.page, a.page.locator('#btn-reset-progress'));
  assert.equal(await a.tampil('#btn-reset-confirm'), true, 'dialog konfirmasi tetap terbuka');
  assert.equal((await a.simpanan()).progress['an-nas'][1].status, LAMA.status);
});

test('menyusun dengan tempo cepat: tidak ada ketukan hilang dan kata tidak bergeser', async (t) => {
  const a = await buka(t, {}, { mode: 'susun' });
  await a.lanjut();
  await a.page.setViewportSize({ width: 390, height: 1000 }); // semua kata terlihat tanpa menggulir
  const ayat = await a.page.evaluate(async () => {
    const data = await (await fetch('./data/juz30-ramah-anak.json')).json();
    return data.surah.find((s) => s.id === 'an-nas').ayat.map((x) => x.potongan.map((p) => p.arab));
  });
  const letak = () => a.page.evaluate(() => {
    const bank = document.querySelector('#options-bank');
    return [...document.querySelectorAll('.option-word-btn:enabled')].map((b) => {
      const r = b.getBoundingClientRect();
      return { kata: b.textContent, x: r.x + r.width / 2, y: r.y + r.height / 2, dx: b.offsetLeft - bank.offsetLeft, dy: b.offsetTop - bank.offsetTop };
    });
  });
  for (const [i, potongan] of ayat.entries()) {
    await a.page.locator('#options-bank').scrollIntoViewIfNeeded();
    await a.page.waitForTimeout(450);
    let sebelum = await letak();
    for (const [k, kata] of potongan.entries()) {
      const o = sebelum.find((x) => x.kata === kata);
      await a.page.mouse.click(o.x, o.y);
      if (k === potongan.length - 1) break;
      assert.equal(await a.page.locator('.placed-word').count(), k + 1, `ayat ${i + 1}: ketukan hilang`);
      const sesudah = await letak();
      const awal = sebelum.filter((x) => x !== o);
      assert.deepEqual(sesudah.map((x) => [x.kata, x.dx, x.dy]), awal.map((x) => [x.kata, x.dx, x.dy]));
      sebelum = sesudah;
      await a.page.waitForTimeout(250);
    }
    assert.match(await a.page.textContent('#halaman-info'), i < 5 ? new RegExp(`${i + 1}/6`) : /selesai/);
    assert.equal(await a.page.textContent('#lives-text'), '3/3');
    if (i < 5) {
      await a.page.waitForTimeout(450);
      await a.page.click('#btn-game-peek');
    }
  }
});

test('kata benar yang terketuk ganda tidak memilih kata lain', async (t) => {
  const a = await buka(t, {}, { mode: 'susun' });
  await a.lanjut();
  const benar = await a.page.evaluate(async () => {
    const data = await (await fetch('./data/juz30-ramah-anak.json')).json();
    return data.surah.find((s) => s.id === 'an-nas').ayat[0].potongan[0].arab;
  });
  const semua = await a.page.locator('.option-word-btn').allTextContents();
  await ketukGanda(a.page, a.page.locator('.option-word-btn').nth(semua.indexOf(benar)));
  assert.equal(await a.page.locator('.placed-word').count(), 1);
  assert.equal(await a.page.textContent('#lives-text'), '3/3');
});

test('rak: layar awal menunjukkan isi tiap surah dan melanjutkan di ayat yang tepat', async (t) => {
  const a = await buka(t, {}, {
    mode: 'susun',
    levelSelesai: [...[1, 2, 3, 4, 5, 6].map((n) => `an-nas:${n}`), 'al-falaq:1'],
  });
  assert.equal(await a.page.locator('.buku').count(), 37);
  assert.equal(await a.tampil('.stage'), false);
  assert.equal(await a.page.locator('.buku.is-penuh').count(), 1);
  assert.equal(await a.page.textContent('.buku[data-surah="al-falaq"] .buku-jumlah'), '1/5');
  // An-Nas sudah penuh, jadi yang ditawarkan surah berikutnya di ayat yang belum tertulis.
  assert.equal(await a.page.textContent('#lanjut-surah'), 'Al-Falaq · Ayat 2');
  await a.lanjut();
  assert.match(await a.page.textContent('#ayah-position'), /Ayat 2\/5/);

  // Tombol Kembali di HP pulang ke rak, dan buku ikut terisi.
  await susunAyat(a.page, 'al-falaq', 1);
  await a.page.goBack();
  assert.equal(await a.tampil('#rak-mushaf'), true);
  assert.equal(await a.page.textContent('.buku[data-surah="al-falaq"] .buku-jumlah'), '2/5');
  await a.page.click('.buku[data-surah="al-ikhlas"]');
  assert.match(await a.page.textContent('#halaman-info'), /Al-Ikhlas/);
});

test('latihan tambahan hanya muncul bila diminta di Pengaturan', async (t) => {
  const a = await buka(t, {}, { presetAnak: 'dampingi', mode: 'susun' });
  const mode = () => a.page.locator('.mode-btn:visible').count();
  await a.lanjut();
  assert.equal(await mode(), 2);
  assert.equal(await a.tampil('.assessment-row'), false);
  await a.page.click('button[data-view="daftar"]');
  await a.page.click('.latihan-btn[data-lengkap="ya"]');
  await a.page.click('button[data-view="daftar"]'); // kembali ke latihan
  assert.equal(await mode(), 4);
  // Lebar huruf berbeda di tiap perangkat, jadi diuji juga dengan huruf ~20% lebih lebar.
  for (const [width, spasi] of [[320, ''], [360, ''], [390, ''], [320, '1.5px']]) {
    await a.page.setViewportSize({ width, height: 780 });
    await a.page.evaluate((s) => document.querySelectorAll('.mode-btn').forEach((b) => { b.style.letterSpacing = s; }), spasi);
    assert.ok((await a.page.evaluate(() => document.documentElement.scrollWidth)) <= width, `meluber di ${width}px`);
    const terpotong = await a.page.evaluate(() => [...document.querySelectorAll('.mode-btn')]
      .filter((b) => b.scrollWidth > b.clientWidth).map((b) => b.textContent.trim()));
    assert.deepEqual(terpotong, [], `label terpotong di ${width}px`);
  }
  await a.page.click('.mode-btn[data-mode="uji"]');
  await a.page.click('button[data-view="daftar"]');
  await a.page.click('.latihan-btn[data-lengkap="tidak"]');
  await a.page.click('button[data-view="daftar"]');
  assert.equal(await mode(), 2);
  assert.equal((await a.simpanan()).mode, 'susun', 'mode tersembunyi tidak boleh tertinggal aktif');
});

test('setelah muraja\'ah, tombol Lanjut kembali ke posisi semula', async (t) => {
  const a = await buka(t, {}, {
    mode: 'susun', activeSurahId: 'al-falaq', activeAyahIndex: 2,
    progress: { 'an-nas': { 1: ULANG } },
  });
  assert.equal(await a.page.textContent('#lanjut-surah'), 'Al-Falaq · Ayat 3');
  await a.mulai();
  assert.equal((await a.simpanan()).activeSurahId, 'al-falaq');
  await a.jawab('ingat');
  assert.equal(await a.tampil('#rak-mushaf'), true);
  assert.equal(await a.page.textContent('#lanjut-surah'), 'Al-Falaq · Ayat 3');
});

test('layar sempit: panah ayat tetap sebaris dan halaman tidak meluber', async (t) => {
  for (const [mode, status] of [['susun', 'belum'], ['baca', 'ulang'], ['potongan', 'ulang'], ['uji', 'hafal']]) {
    const a = await buka(t, {}, {
      mode, activeSurahId: 'an-naba', activeAyahIndex: 38,
      progress: { 'an-naba': { 39: { status, repeats: 12, tingkat: 1, terakhir: '2020-01-01' } } },
    });
    await a.lanjut();
    for (const width of [320, 360, 390]) {
      await a.page.setViewportSize({ width, height: 780 });
      const [kiri, kanan] = [await a.page.locator('#btn-prev-ayah').boundingBox(), await a.page.locator('#btn-next-ayah').boundingBox()];
      assert.ok(Math.abs(kiri.y - kanan.y) < 2, `${mode} ${width}px: panah turun baris`);
      assert.ok((await a.page.evaluate(() => document.documentElement.scrollWidth)) <= width, `${mode} ${width}px meluber`);
    }
  }
});

test('pita judul halaman: nama Latin besar di atas, Arab & arti di bawah, muat di 320-360px', async (t) => {
  const { surah: daftar } = JSON.parse(await readFile(join(ROOT, 'data/juz30-ramah-anak.json'), 'utf8'));
  // Al-'Adiyat punya arti terpanjang, jadi pita boleh turun baris tetapi tidak terpotong.
  for (const [id, theme] of [['an-nasr', 'light'], ['al-adiyat', 'dark']]) {
    const surah = daftar.find((s) => s.id === id);
    const a = await buka(t, {}, { mode: 'susun', activeSurahId: id, theme });
    await a.lanjut();
    assert.equal(await a.tampil('#halaman-judul-arti'), true);
    assert.equal(await a.page.textContent('#halaman-judul-latin'), surah.nama);
    assert.equal(await a.page.textContent('#halaman-judul-arti'), surah.artiNama);
    assert.equal(await a.page.textContent('#halaman-judul-arab'), `سُورَةُ ${surah.namaArab}`);
    assert.equal(await a.page.getAttribute('#halaman-mushaf', 'aria-label'), `Halaman Surah ${surah.nama}`);
    for (const width of [320, 360]) {
      await a.page.setViewportSize({ width, height: 780 });
      const u = await a.page.evaluate(() => {
        const pita = document.querySelector('#halaman-judul').getBoundingClientRect();
        const latin = document.querySelector('#halaman-judul-latin').getBoundingClientRect();
        const arab = document.querySelector('#halaman-judul-arab').getBoundingClientRect();
        const arti = document.querySelector('#halaman-judul-arti').getBoundingClientRect();
        const dalam = (k) => k.left >= pita.left && k.right <= pita.right && k.top >= pita.top && k.bottom <= pita.bottom;
        return {
          luber: document.documentElement.scrollWidth - innerWidth,
          muat: dalam(latin) && dalam(arab) && dalam(arti),
          latinDiAtas: latin.bottom <= arab.top + 1,
          tengah: Math.abs((latin.left + latin.right) / 2 - (pita.left + pita.right) / 2),
          latinFont: parseFloat(getComputedStyle(document.querySelector('#halaman-judul-latin')).fontSize),
          arabFont: parseFloat(getComputedStyle(document.querySelector('#halaman-judul-arab')).fontSize),
        };
      });
      const info = `${id} ${width}px: ${JSON.stringify(u)}`;
      assert.ok(u.luber <= 0 && u.muat, `pita judul meluber — ${info}`);
      assert.ok(u.latinDiAtas, `nama Latin tidak di atas nama Arab — ${info}`);
      assert.ok(u.tengah <= 2, `nama Latin tidak di tengah — ${info}`);
      assert.ok(u.latinFont > u.arabFont, `nama Latin harus lebih besar dari nama Arab — ${info}`);
    }
  }
});

test('huruf Arab di halaman mushaf punya ruang vertikal di semua ukuran', async (t) => {
  const { surah: daftar } = JSON.parse(await readFile(join(ROOT, 'data/juz30-ramah-anak.json'), 'utf8'));
  for (const [id, theme, arabicFont] of [['al-kafirun', 'light', 'mushaf'], ['an-nasr', 'dark', 'jelas']]) {
    const surah = daftar.find((s) => s.id === id);
    const a = await buka(t, {}, {
      mode: 'susun', activeSurahId: id, theme, arabicFont,
      levelSelesai: surah.ayat.slice(1).map((ayat) => `${id}:${ayat.nomor}`),
    });
    await a.lanjut();
    await a.page.evaluate(() => document.fonts.ready);
    for (const width of [320, 360, 390]) {
      await a.page.setViewportSize({ width, height: 780 });
      for (const root of [16, 20]) {
        for (const size of ['sm', 'md', 'lg']) {
          const u = await a.page.evaluate(([akar, z]) => {
            document.documentElement.style.fontSize = `${akar}px`;
            document.querySelector(`.size-btn[data-size="${z}"]`).click();
            const el = (s) => document.querySelector(s);
            const ctx = document.createElement('canvas').getContext('2d');
            const tinta = (e) => {
              const gaya = getComputedStyle(e);
              ctx.font = `${gaya.fontSize} ${gaya.fontFamily}`;
              const m = ctx.measureText(e.textContent);
              return { atas: m.actualBoundingBoxAscent, bawah: m.actualBoundingBoxDescent };
            };
            const judul = el('#halaman-judul-arab');
            const tintaJudul = tinta(judul);
            const penanda = document.createElement('span'); // kotak kosong duduk tepat di garis dasar huruf
            penanda.style.display = 'inline-block';
            judul.append(penanda);
            const dasar = penanda.getBoundingClientRect().bottom;
            penanda.remove();
            const pita = el('#halaman-judul').getBoundingClientRect();
            const gulir = el('#halaman-gulir');
            const baris = parseFloat(getComputedStyle(el('#halaman-isi')).lineHeight);
            return {
              ruangAtas: dasar - tintaJudul.atas - pita.top,
              ruangBawah: pita.bottom - dasar - tintaJudul.bawah,
              sisaBaris: Math.min(...[...document.querySelectorAll('.halaman-teks')].map((e) => {
                const k = tinta(e);
                return baris - k.atas - k.bawah;
              })),
              jumlahBaris: gulir.clientHeight / baris,
              luberIsi: gulir.scrollWidth - gulir.clientWidth,
              luberLayar: document.documentElement.scrollWidth - innerWidth,
              luberJudul: el('#halaman-judul').scrollWidth - el('#halaman-judul').clientWidth,
              arab: judul.textContent,
              arti: el('#halaman-judul-arti').textContent,
            };
          }, [root, size]);
          const info = `${id} ${width}px root ${root}px ${size}: ${JSON.stringify(u)}`;
          assert.ok(u.ruangAtas >= 1 && u.ruangBawah >= 1, `judul terpotong — ${info}`);
          assert.ok(u.sisaBaris >= 0, `huruf lebih tinggi daripada barisnya — ${info}`);
          // Di HP (<=600px) halaman yang belum dibuka sengaja 2 baris agar latihan tidak
          // terdorong jauh; di layar lebar tetap 3 baris. Yang penting huruf tidak terpotong.
          const barisMin = width <= 600 ? 2 : 3;
          assert.ok(
            u.jumlahBaris >= barisMin && u.jumlahBaris < barisMin + 0.5,
            `bukan ${barisMin} baris — ${info}`,
          );
          assert.ok(u.luberIsi <= 0 && u.luberLayar <= 0 && u.luberJudul <= 0, `meluber — ${info}`);
          assert.equal(u.arab, `سُورَةُ ${surah.namaArab}`);
          assert.equal(u.arti, surah.artiNama);
        }
      }
    }
  }
});

test('Al-Kafirun dengan tajwid menyala: lam-alif diwarnai utuh, dengan atau tanpa Highlight API', async (t) => {
  const { surah: daftar } = JSON.parse(await readFile(join(ROOT, 'data/juz30-ramah-anak.json'), 'utf8'));
  const { ayat } = daftar.find((s) => s.id === 'al-kafirun');
  const state = {
    mode: 'susun', activeSurahId: 'al-kafirun', tajwidColors: true,
    levelSelesai: ayat.slice(1).map((a) => `al-kafirun:${a.nomor}`),
  };
  for (const arabicFont of ['mushaf', 'jelas']) {
    const a = await buka(t, {}, { ...state, arabicFont });
    await a.lanjut();
    for (const width of [390, 320]) {
      await a.page.setViewportSize({ width, height: 780 });
      const u = await a.page.evaluate(() => ({
        mad: [...CSS.highlights.get('tj-madd-jaiz')]
          .filter((r) => r.startContainer.parentElement.closest('#halaman-isi'))
          .map((r) => r.toString()),
        teks: [...document.querySelectorAll('.halaman-teks')].map((e) => [e.textContent, e.childNodes.length]),
        luber: document.documentElement.scrollWidth - innerWidth,
      }));
      // Ayat 2-5 masing-masing punya satu lam-alif bermad; waw di ayat 3-5 tidak ikut.
      assert.equal(u.mad.filter((m) => m === '\u0644\u064E\u0627\u0653').length, 4, JSON.stringify(u.mad));
      assert.deepEqual(u.teks, ayat.slice(1).map((x) => [x.arab, 1]));
      assert.ok(u.luber <= 0, `meluber di ${width}px`);
    }
  }
  // Browser lama: satu span per potongan, kata tidak pernah dipecah.
  const context = await browser.newContext({ viewport: { width: 320, height: 780 } });
  t.after(() => context.close());
  const page = await context.newPage();
  const galat = [];
  page.on('pageerror', (e) => galat.push(e.message));
  await page.addInitScript(([k, s]) => {
    delete window.Highlight;
    localStorage.setItem(k, JSON.stringify(s));
  }, [KEY, { progress: {}, pengenalanSelesai: true, ...state }]);
  await page.goto(url);
  await page.click('#btn-lanjut');
  const teks = await page.evaluate(() => [...document.querySelectorAll('.halaman-teks')]
    .map((e) => [e.textContent, e.childNodes.length, e.querySelectorAll('.tj').length]));
  assert.deepEqual(teks, ayat.slice(1).map((x) => [x.arab, 1, 1]));
  assert.deepEqual(galat, []);
});

test('kartu Ulang hafalan mencakup surah luar Juz 30 (Al-Fatihah)', async (t) => {
  const a = await buka(t, {}, {
    mode: 'baca',
    progress: { 'an-nas': { 2: ULANG }, 'al-fatihah': { 1: ULANG } },
  });
  assert.equal(await a.kartu(), '2 ayat menunggu diulang', 'Juz 30 + Al-Fatihah terhitung');
  await a.mulai();
  assert.equal(await a.page.textContent('#bar-sesi-info'), "Muraja'ah 1 dari 2");
  assert.equal(await a.page.textContent('#ayah-position'), 'Ayat 2/6');
  assert.match(await a.page.textContent('#surah-title'), /An-Nas/);

  await a.jawab('lupa');
  await a.page.waitForFunction(
    () => document.getElementById('bar-sesi-info').textContent === "Muraja'ah 2 dari 2"
  );
  assert.match(await a.page.textContent('#surah-title'), /Al-Fatihah/);
  assert.equal(await a.page.textContent('#ayah-position'), 'Ayat 1/7');

  await a.jawab('ingat');
  assert.match(await a.kartu(), /^Selesai! 1 dari 2 ayat diingat\./);
  const s = await a.simpanan();
  assert.equal(s.progress['al-fatihah']['1'].status, 'hafal', 'progres surah luar tersimpan');
  assert.ok(s.surahDiunduh.includes('al-fatihah'));
});

test('sesi murajaah: berkas surah gagal dimuat (luring) memberi pesan dan tidak dihitung selesai', async (t) => {
  const a = await buka(t, {}, {
    mode: 'baca',
    progress: { 'al-fatihah': { 1: ULANG } },
  });
  assert.equal(await a.kartu(), '1 ayat menunggu diulang');
  await a.page.route('**/data/full/surah-001.json', (route) => route.abort());
  await a.mulai();
  await a.page.waitForFunction(() =>
    document.getElementById('bar-sesi-info').textContent.startsWith('Ayat belum bisa dimuat')
  );
  const pesan = await a.page.textContent('#bar-sesi-info');
  assert.equal(pesan, 'Ayat belum bisa dimuat. Sambungkan internet, lalu coba lagi.');
  assert.equal(await a.page.isVisible('#btn-sesi-lihat'), true);
  assert.equal(await a.page.textContent('#btn-sesi-lihat'), 'Coba lagi');
  assert.equal(await a.page.isVisible('#btn-sesi-lupa'), false, 'Lupa disembunyikan');
  assert.equal(await a.page.isVisible('#btn-sesi-ingat'), false, 'Ingat disembunyikan');
  const teksKartu = await a.page.textContent('#kartu-murajaah-jumlah');
  assert.ok(!teksKartu.includes('Selesai'), 'sesi tidak dianggap selesai');
  const s = await a.simpanan();
  assert.equal(s.progress['al-fatihah']['1'].status, 'ulang', 'ayat tidak dihitung selesai');

  // Coba lagi saat masih gagal: pesan tetap, tetap tidak dihitung.
  await a.page.click('#btn-sesi-lihat');
  await a.page.waitForTimeout(300);
  assert.match(await a.page.textContent('#bar-sesi-info'), /^Ayat belum bisa dimuat/);
  assert.equal((await a.simpanan()).progress['al-fatihah']['1'].status, 'ulang');

  // Sambungkan internet lalu Coba lagi: ayat tampil dan bisa dijawab.
  await a.page.unroute('**/data/full/surah-001.json');
  await a.page.click('#btn-sesi-lihat');
  await a.page.waitForFunction(
    () => document.getElementById('bar-sesi-info').textContent === "Muraja'ah 1 dari 1"
  );
  assert.match(await a.page.textContent('#surah-title'), /Al-Fatihah/);
  assert.equal(await a.page.textContent('#btn-sesi-lihat'), 'Lihat ayat');
  await a.jawab('ingat');
  assert.match(await a.kartu(), /^Selesai! 1 dari 1 ayat diingat\./);
  assert.equal((await a.simpanan()).progress['al-fatihah']['1'].status, 'hafal');
});

test('Surah Aktif mengikuti kartu juz dan dikelompokkan per juz', async (t) => {
  const a = await buka(t, {}, { mode: 'susun', surahDiunduh: ['al-fatihah', 'al-mulk'] });
  const potret = () =>
    a.page.evaluate(() => ({
      label: document.getElementById('dataset-source').textContent.trim(),
      grup: [...document.querySelectorAll('#surah-select optgroup')].map((g) => ({
        label: g.label,
        opsi: [...g.querySelectorAll('option')].map((o) => o.value),
      })),
    }));

  // Bawaan: Juz 30 lebih dulu, lalu Juz 1 & Juz 29 yang sudah diunduh.
  let p = await potret();
  assert.deepEqual(p.grup.map((g) => g.label), ['Juz 30', 'Juz 1', 'Juz 29']);
  assert.deepEqual(p.grup[1].opsi, ['al-fatihah']);
  assert.deepEqual(p.grup[2].opsi, ['al-mulk']);
  assert.equal(p.grup[0].opsi.length, 37);
  assert.equal(p.label, '39 Surah');

  // Kartu Juz 1 diketuk: daftar mengikuti Juz 1, surah terunduh lain tetap ada.
  await a.page.click('.juz-kartu[data-juz="1"]');
  await a.page.waitForTimeout(200);
  p = await potret();
  assert.deepEqual(p.grup.map((g) => g.label), ['Juz 1', 'Juz 29', 'Juz 30']);
  assert.equal(p.label, '39 Surah');
  assert.equal(await a.page.textContent('#juz-judul'), 'Juz 1');

  // Pengaturan menampilkan Surah Aktif; pilih surah juz lain dari situ.
  await a.page.click('button[data-view="daftar"]');
  await a.page.waitForSelector('#surah-select:visible');
  assert.equal(await a.page.inputValue('#surah-select'), 'an-nas');
  await a.page.selectOption('#surah-select', 'al-mulk');
  await a.page.waitForFunction(() => /Al-Mulk/.test(document.getElementById('halaman-info').textContent));
  assert.equal(await a.page.inputValue('#surah-select'), 'al-mulk', 'surah juz lain terbuka dari Surah Aktif');
  p = await potret();
  assert.equal(p.grup[0].label, 'Juz 1', 'kelompok juz yang diikuti tetap lebih dulu');
  assert.deepEqual(p.grup[0].opsi, ['al-fatihah'], 'surah terunduh lain tetap ada');
  assert.equal(p.label, '39 Surah');

  // Kembali ke Beranda, ketuk Juz 30: Juz 30 jadi kelompok pertama lagi.
  await a.page.click('.btn-ke-rak');
  await a.page.waitForSelector('#rak-mushaf:not([hidden])');
  await a.page.waitForTimeout(450);
  await a.page.click('.juz-kartu[data-juz="30"]');
  await a.page.waitForTimeout(200);
  p = await potret();
  assert.deepEqual(p.grup.map((g) => g.label), ['Juz 30', 'Juz 1', 'Juz 29']);
  assert.equal(p.label, '39 Surah');
});

test('label baru muat di layar 320px dan mengikuti status', async (t) => {
  const a = await buka(t, { 1: LAMA }, { mode: 'baca', modeLengkap: true, levelSelesai: ['al-falaq:1'] });
  await a.page.setViewportSize({ width: 320, height: 780 });
  const periksa = async (...selektor) => {
    // Huruf dibuat ~10% lebih lebar karena lebarnya berbeda di tiap perangkat.
    const masalah = await a.page.evaluate((daftar) => daftar.flatMap((s) => [...document.querySelectorAll(s)]).filter((el) => {
      el.style.letterSpacing = '0.6px';
      const r = el.getBoundingClientRect();
      return !r.width || el.scrollWidth > el.clientWidth || r.left < 0 || r.right > innerWidth;
    }).map((el) => el.textContent.trim()), selektor);
    assert.deepEqual(masalah, []);
    assert.ok((await a.page.evaluate(() => document.documentElement.scrollWidth)) <= 320, 'halaman meluber');
  };

  assert.equal(await a.page.textContent('#rak-info'), '2 ayat selesai · ★ 0/37 surah selesai');
  await periksa('.rak-judul', '.rak-info');

  await a.page.click('.buku[data-surah="an-nas"]');
  await a.page.waitForTimeout(450);
  assert.equal(await a.page.textContent('#surah-meta'), '6 Ayat · Manusia');
  await periksa('.btn-ke-rak', '#btn-mark-ulang', '#btn-mark-hafal', '#btn-repeat');
  await a.page.click('#btn-mark-ulang');
  assert.equal(await a.page.textContent('#mark-ulang-label'), 'Batalkan tanda');
  await a.page.click('#btn-mark-hafal');
  assert.equal(await a.page.textContent('#mark-ulang-label'), 'Tandai perlu diulang');
  assert.equal(await a.page.textContent('#mark-hafal-label'), 'Batalkan hafal');
  await periksa('#btn-mark-ulang', '#btn-mark-hafal');

  await a.page.click('.mode-btn[data-mode="susun"]');
  assert.match(await a.page.textContent('#halaman-info'), / · 0 poin$/);
  await periksa('#btn-halaman');
  // "Mulai ulang susunan" baru muncul setelah ada kata yang tersusun.
  const kata = await a.page.evaluate(async () => {
    const data = await (await fetch('./data/juz30-ramah-anak.json')).json();
    return data.surah.find((x) => x.id === 'an-nas').ayat[1].potongan[0].arab;
  });
  const opsi = a.page.locator('.option-word-btn');
  await a.page.waitForTimeout(450);
  await opsi.nth((await opsi.allTextContents()).indexOf(kata)).click();
  await periksa('#btn-restart-level');
  await a.page.waitForTimeout(450);
  await a.page.click('#btn-restart-level');
  await a.page.click('#btn-halaman');
  assert.equal(await a.page.textContent('#btn-halaman'), 'Tutup halaman');
  await susunAyat(a.page, 'an-nas', 1);
  await a.page.waitForSelector('#game-outcome-bar:not([hidden])');
  assert.equal(await a.page.textContent('#btn-game-retry'), 'Ulangi ayat');
  await periksa('#btn-game-retry', '#btn-game-peek');

  await a.page.click('button[data-view="daftar"]');
  await periksa('.filter-bar', '.filter-btn');
  await a.page.evaluate(() => {
    document.querySelector('#offline-banner').hidden = false;
    document.querySelector('#celebration-modal').hidden = false;
  });
  await periksa('#offline-banner', '.celebration-btn', '.celebration-dismiss');
});

/** Keadaan tombol Dengar dan elemen audionya. */
const keadaanAudio = (page) => page.evaluate(() => {
  const audio = document.querySelector('#audio-ayah');
  const tombol = document.querySelector('#btn-dengar');
  return {
    src: audio.getAttribute('src'),
    berhenti: audio.paused,
    label: tombol.textContent.trim(),
    aria: tombol.getAttribute('aria-label'),
  };
});
const sedangMemutar = (page) => page.waitForFunction(() => {
  const audio = document.querySelector('#audio-ayah');
  return !audio.paused && audio.currentTime > 0;
});

/** Tandai paket Juz 30 sudah tersimpan dan layani audio lewat route uji. */
async function siapkanAudio(page, paket = true) {
  await page.evaluate(async (nama) => {
    const cache = await caches.open('hafalan-juz30-audio-v1');
    await cache.put(
      new URL(`./audio/qari/status/${nama === 'paket' ? 'paket-juz30' : 'surah-al-fatihah'}.json`, location.href).href,
      new Response('{}', { headers: { 'content-type': 'application/json' } })
    );
  }, paket ? 'paket' : 'surah');
}

async function layaniMp3(page) {
  await page.route('**/*.mp3', (r) =>
    r.fulfill({ status: 200, contentType: 'audio/mpeg', body: AUDIO_MP3 })
  );
}

test('tombol Dengar tersedia di mode Baca dan Susun, tidak di Sembunyi/Uji', async (t) => {
  const a = await buka(t, {}, { modeLengkap: true });
  for (const surah of ['an-nas', 'al-falaq', 'al-ikhlas', 'ad-duha']) {
    await a.page.click(`.buku[data-surah="${surah}"]`);
    for (const mode of ['baca', 'susun']) {
      await a.page.click(`.mode-btn[data-mode="${mode}"]`);
      assert.equal(await a.tampil('#btn-dengar'), true, `${surah} ${mode}`);
    }
    await a.page.click('.btn-ke-rak');
  }
  // Di Sembunyi dan Uji, audio akan membocorkan jawaban.
  await a.page.click('.buku[data-surah="an-nas"]');
  for (const mode of ['potongan', 'uji']) {
    await a.page.click(`.mode-btn[data-mode="${mode}"]`);
    assert.equal(await a.tampil('#btn-dengar'), false, mode);
  }
});

test('MP-26: Dengar Juz 30 belum diunduh langsung memutar ayat itu, tanpa modal', async (t) => {
  const a = await buka(t, {});
  await layaniMp3(a.page);
  const diminta = [];
  a.page.on('request', (r) => { if (r.url().endsWith('.mp3')) diminta.push(new URL(r.url()).pathname); });
  await a.lanjut();
  await a.page.click('#btn-dengar');
  await sedangMemutar(a.page);
  assert.equal(await a.page.locator('#audio-modal').isVisible(), false, 'tanpa modal');
  assert.equal(diminta.length, 1, 'hanya satu berkas ayat yang diminta');
  assert.match(diminta[0], /114001\.mp3$/, 'berkas ayat yang sedang aktif');

  // Setelah memutar tanpa paket, tombol unduh kecil muncul di bawah baris Dengar.
  await a.page.waitForSelector('#btn-unduh-audio:not([hidden])');
  assert.equal((await a.page.textContent('#btn-unduh-audio')).trim(), 'Unduh untuk offline (51,2 MB)');
  await a.page.click('#btn-unduh-audio');
  await a.page.waitForSelector('#audio-modal:not([hidden])');
  await a.page.waitForFunction(() => document.querySelector('#btn-audio-utama').textContent.startsWith('Unduh paket'));
  assert.match(await a.page.textContent('#audio-modal-judul'), /^Audio Juz 30$/);
  assert.match(await a.page.textContent('#audio-modal-desc'), /51,2 MB/);
  assert.equal(await a.page.locator('#btn-audio-online').isVisible(), false, 'paket Juz 30 tidak ditawarkan streaming');
  assert.match(await a.page.textContent('#btn-audio-utama'), /Unduh paket/);
  await a.page.click('#btn-audio-tutup');
  assert.equal(await a.page.locator('#audio-modal').isVisible(), false);
});

test('Dengar: bisa dihentikan, diputar sampai selesai, lalu diulang', async (t) => {
  const a = await buka(t, {});
  await siapkanAudio(a.page);
  await layaniMp3(a.page);
  const diminta = [];
  a.page.on('request', (r) => { if (r.url().endsWith('.mp3')) diminta.push(new URL(r.url()).pathname); });
  await a.lanjut();
  await a.page.waitForTimeout(300);
  assert.deepEqual(diminta, [], 'audio tidak boleh dimuat sebelum diketuk');
  const awal = { src: null, berhenti: true, label: 'Dengar', aria: 'Dengar ayat 1' };
  assert.deepEqual(await keadaanAudio(a.page), awal);

  await a.page.click('#btn-dengar');
  await sedangMemutar(a.page);
  assert.deepEqual([...new Set(diminta)], ['/audio/qari/114/001.mp3']);
  assert.deepEqual(await keadaanAudio(a.page), {
    src: 'audio/qari/114/001.mp3', berhenti: false, label: 'Hentikan', aria: 'Hentikan ayat 1',
  });
  await a.page.click('#btn-dengar');
  assert.deepEqual(await keadaanAudio(a.page), awal);

  await a.page.click('#btn-dengar');
  await sedangMemutar(a.page);
  await a.page.evaluate(() => {
    const audio = document.querySelector('#audio-ayah');
    audio.currentTime = audio.duration - 0.2;
  });
  await a.page.waitForFunction(() => document.querySelector('#dengar-label').textContent === 'Dengar lagi');
  assert.equal((await keadaanAudio(a.page)).aria, 'Dengar lagi ayat 1');
  await a.page.click('#btn-dengar');
  await sedangMemutar(a.page);
  assert.ok(await a.page.evaluate(() => document.querySelector('#audio-ayah').currentTime < 3), 'diulang dari awal');
  assert.equal((await keadaanAudio(a.page)).label, 'Hentikan');
  assert.equal((await a.simpanan()).progress['an-nas']?.[1]?.repeats ?? 0, 0, 'hitungan Diulang tidak berubah');
});

test('setiap perpindahan menghentikan audio', async (t) => {
  const a = await buka(t, {});
  await siapkanAudio(a.page);
  await layaniMp3(a.page);
  await a.lanjut();
  const pindah = {
    ayat: () => a.page.click('#btn-next-ayah'),
    'papan ketik': () => a.page.keyboard.press('ArrowLeft'),
    mode: () => a.page.click('.mode-btn[data-mode="susun"]'),
    pengaturan: async () => {
      await a.page.click('button[data-view="daftar"]');
      await a.page.click('button[data-view="daftar"]');
    },
    'tombol Kembali': async () => {
      await a.page.goBack();
      await a.page.click('.buku[data-surah="an-nas"]');
    },
    rak: async () => {
      await a.page.click('.btn-ke-rak');
      await a.page.click('.buku[data-surah="al-falaq"]');
    },
  };
  for (const [nama, aksi] of Object.entries(pindah)) {
    await a.page.click('#btn-dengar');
    await sedangMemutar(a.page);
    await aksi();
    await a.page.waitForTimeout(100);
    const k = await keadaanAudio(a.page);
    assert.deepEqual([k.src, k.berhenti, k.label], [null, true, 'Dengar'], nama);
  }
  await a.page.click('#btn-dengar');
  await sedangMemutar(a.page);
  assert.equal((await keadaanAudio(a.page)).src, 'audio/qari/113/001.mp3');
  // Pindah seketika, sebelum play() sempat selesai, bukan kegagalan.
  await a.page.evaluate(() => document.querySelector('#btn-next-ayah').click());
  await a.page.waitForTimeout(100);
  assert.equal(await a.page.textContent('#dengar-status'), '');
  assert.equal((await keadaanAudio(a.page)).aria, 'Dengar ayat 2');
});

test('audio yang gagal dimuat memberi pesan ramah dan bisa dicoba lagi', async (t) => {
  const a = await buka(t, {});
  await siapkanAudio(a.page);
  await a.page.route('**/*.mp3', (r) => r.abort());
  await a.lanjut();
  await a.page.click('#btn-dengar');
  await a.page.waitForFunction(() => document.querySelector('#dengar-status').textContent !== '');
  assert.match(await a.page.textContent('#dengar-status'), /Coba lagi/);
  assert.equal((await keadaanAudio(a.page)).label, 'Dengar');
  await a.page.unroute('**/*.mp3');
  await layaniMp3(a.page);
  await a.page.click('#btn-dengar');
  await sedangMemutar(a.page);
  assert.equal(await a.page.textContent('#dengar-status'), '');
});

/** Hitung pemanggilan play() sungguhan dan percepat akhir ayat untuk uji pengulangan. */
async function siapkanHitungPlay(page) {
  await page.evaluate(() => {
    const asli = HTMLMediaElement.prototype.play;
    window.__putaranPlay = 0;
    HTMLMediaElement.prototype.play = function (...arg) {
      window.__putaranPlay += 1;
      return asli.apply(this, arg);
    };
  });
}
const akhiriAyat = (page) =>
  page.evaluate(() => {
    const a = document.querySelector('#audio-ayah');
    a.currentTime = a.duration - 0.05;
  });
const pilihUlang = async (page, labelTarget) => {
  for (let i = 0; i < 8; i += 1) {
    const sekarang = (await page.textContent('#btn-ulang-audio')).trim();
    if (sekarang === labelTarget) return;
    await page.click('#btn-ulang-audio');
    await page.waitForTimeout(450); // jeda guard ketukan ganda
  }
  throw new Error(`tidak sampai ke ${labelTarget}`);
};

test('MP-17: pilihan Ulang berganti 1× → 3× → 5× → 10× → Terus → 1× dan tersimpan di perangkat', async (t) => {
  const a = await buka(t, {}, { mode: 'baca', presetAnak: 'dampingi', activeSurahId: 'an-nas' });
  await a.lanjut();
  const urutan = ['Ulang: 1×', 'Ulang: 3×', 'Ulang: 5×', 'Ulang: 10×', 'Ulang: Terus', 'Ulang: 1×'];
  assert.equal((await a.page.textContent('#btn-ulang-audio')).trim(), urutan[0]);
  for (let i = 1; i < urutan.length; i += 1) {
    await a.page.click('#btn-ulang-audio');
    await a.page.waitForTimeout(450);
    assert.equal((await a.page.textContent('#btn-ulang-audio')).trim(), urutan[i]);
    assert.equal((await a.simpanan()).audioUlang, [1, 3, 5, 10, 0, 1][i]);
  }
  // Pilihan tersimpan setelah muat ulang.
  await pilihUlang(a.page, 'Ulang: 3×');
  await a.page.reload();
  await a.page.waitForSelector('#workspace:not([hidden])');
  assert.equal((await a.page.textContent('#btn-ulang-audio')).trim(), 'Ulang: 3×');
  assert.equal((await a.simpanan()).audioUlang, 3);
});

test('MP-17: 3× memutar ayat yang sama tepat 3 kali dengan hitungan dan jeda', async (t) => {
  const a = await buka(t, {}, { mode: 'baca', presetAnak: 'dampingi', activeSurahId: 'an-nas' });
  await siapkanAudio(a.page);
  await layaniMp3(a.page);
  await a.lanjut();
  await pilihUlang(a.page, 'Ulang: 3×');
  await siapkanHitungPlay(a.page);
  const diminta = [];
  a.page.on('request', (r) => { if (r.url().endsWith('.mp3')) diminta.push(new URL(r.url()).pathname); });

  await a.page.click('#btn-dengar');
  await sedangMemutar(a.page);
  assert.equal(await a.page.evaluate(() => window.__putaranPlay), 1);
  assert.equal((await a.page.textContent('#btn-ulang-audio')).trim(), '1 dari 3');
  assert.equal(await a.page.textContent('#dengar-status'), '', 'hitungan tidak menambah baris');

  await akhiriAyat(a.page);
  await a.page.waitForFunction(() => document.querySelector('#btn-ulang-audio').textContent.trim() === '2 dari 3');
  await a.page.waitForFunction(() => window.__putaranPlay === 2);
  assert.deepEqual(diminta, ['/audio/qari/114/001.mp3'], 'ayat yang sama, bukan berkas lain');

  await akhiriAyat(a.page);
  await a.page.waitForFunction(() => document.querySelector('#btn-ulang-audio').textContent.trim() === '3 dari 3');
  await a.page.waitForFunction(() => window.__putaranPlay === 3);
  await akhiriAyat(a.page);
  await a.page.waitForFunction(() => document.querySelector('#dengar-label').textContent === 'Dengar lagi');
  assert.equal(await a.page.evaluate(() => window.__putaranPlay), 3, 'tepat 3 kali');
  assert.equal(await a.page.textContent('#dengar-status'), '', 'tidak ada baris hitungan');
  assert.equal((await a.page.textContent('#btn-ulang-audio')).trim(), 'Ulang: 3×', 'kembali ke label semula');
  await a.page.waitForTimeout(1300);
  assert.equal(await a.page.evaluate(() => window.__putaranPlay), 3, 'tidak ada putaran ke-4');
});

test('MP-17: Terus berjalan sampai dihentikan; berhenti saat jeda bila pindah ayat', async (t) => {
  const a = await buka(t, {}, { mode: 'baca', presetAnak: 'dampingi', activeSurahId: 'an-nas' });
  await siapkanAudio(a.page);
  await layaniMp3(a.page);
  await a.lanjut();
  await pilihUlang(a.page, 'Ulang: Terus');
  await siapkanHitungPlay(a.page);

  await a.page.click('#btn-dengar');
  await sedangMemutar(a.page);
  await akhiriAyat(a.page);
  await a.page.waitForFunction(() => window.__putaranPlay === 2);
  await a.page.waitForFunction(() => document.querySelector('#btn-ulang-audio').textContent.trim() === 'Ke-2');
  assert.equal(await a.page.textContent('#dengar-status'), '');
  await akhiriAyat(a.page);
  await a.page.waitForFunction(() => window.__putaranPlay === 3);
  await a.page.click('#btn-dengar'); // hentikan saat jeda
  assert.equal(await a.page.evaluate(() => document.querySelector('#audio-ayah').hasAttribute('src')), false);
  await a.page.waitForTimeout(1300);
  assert.equal(await a.page.evaluate(() => window.__putaranPlay), 3, 'jeda dibatalkan saat dihentikan');

  // Mulai lagi, lalu pindah ayat saat sedang jeda.
  await a.page.click('#btn-dengar');
  await sedangMemutar(a.page);
  await akhiriAyat(a.page);
  await a.page.waitForFunction(() => window.__putaranPlay === 5);
  await a.page.click('#btn-next-ayah');
  await a.page.waitForTimeout(1300);
  assert.equal(await a.page.evaluate(() => window.__putaranPlay), 5, 'tidak ada audio ayat lama setelah pindah ayat');
  assert.equal(await a.page.evaluate(() => document.querySelector('#audio-ayah').hasAttribute('src')), false);
  assert.equal((await a.page.textContent('#btn-ulang-audio')).trim(), 'Ulang: Terus', 'kembali ke label semula');
});

test('MP-17: pilihan Ulang tidak menggeser pilihan kata di Susun 360×740 sebelum & saat audio diputar', async (t) => {
  const a = await buka(t, {}, { mode: 'susun', presetAnak: 'dampingi', activeSurahId: 'an-nas' });
  await a.page.setViewportSize({ width: 360, height: 740 });
  await siapkanAudio(a.page);
  await layaniMp3(a.page);
  await a.lanjut();
  await a.page.waitForFunction(() => document.body.dataset.view === 'latihan');
  await a.page.waitForTimeout(300);
  const ukur = () =>
    a.page.evaluate(() => {
      const o = document.getElementById('options-section').getBoundingClientRect();
      const d = document.getElementById('dengar').getBoundingClientRect();
      const r = document.querySelector('.dengar-bar').getBoundingClientRect();
      return {
        optionsTop: Math.round(o.top),
        tinggiDengar: Math.round(d.height),
        barisKanan: Math.round(r.right),
        overflow: document.documentElement.scrollWidth - innerWidth,
      };
    });
  await pilihUlang(a.page, 'Ulang: 3×');
  const sebelum = await ukur();
  assert.equal(sebelum.optionsTop, 664, 'posisi pilihan kata sama dengan v67');
  assert.ok(sebelum.barisKanan <= 360, 'tombol Ulang muat di 360px');
  assert.equal(sebelum.overflow, 0);
  assert.equal((await a.page.textContent('#btn-ulang-audio')).trim(), 'Ulang: 3×');

  await a.page.click('#btn-dengar');
  await sedangMemutar(a.page);
  await akhiriAyat(a.page);
  await a.page.waitForFunction(() => document.querySelector('#btn-ulang-audio').textContent.trim() === '2 dari 3');
  const saat = await ukur();
  assert.equal(saat.optionsTop, sebelum.optionsTop, 'pilihan kata tidak turun saat audio/jeda');
  assert.equal(saat.tinggiDengar, sebelum.tinggiDengar, 'tombol tidak menambah tinggi');
  assert.equal(saat.overflow, 0);
  await a.page.click('#btn-dengar');
});

test('tombol Dengar cukup besar dan muat di layar sempit', async (t) => {
  const a = await buka(t, {});
  await a.lanjut();
  for (const mode of ['baca', 'susun']) {
    await a.page.click(`.mode-btn[data-mode="${mode}"]`);
    for (const width of [320, 360, 390]) {
      await a.page.setViewportSize({ width, height: 780 });
      const b = await a.page.locator('#btn-dengar').boundingBox();
      assert.ok(b.height >= 44 && b.x >= 0 && b.x + b.width <= width, `${mode} ${width}px`);
      assert.ok((await a.page.evaluate(() => document.documentElement.scrollWidth)) <= width, `${mode} ${width}px meluber`);
    }
  }
});

test('service worker menyimpan audio dan melayani permintaan Range (iOS, offline)', async (t) => {
  const context = await browser.newContext();
  t.after(() => context.close());
  const page = await context.newPage();
  // Bukan halaman aplikasi: di 127.0.0.1 aplikasi sengaja melepas service worker.
  await page.goto(`${url}manifest.json`);
  const hasil = await page.evaluate(async () => {
    await navigator.serviceWorker.register('/sw.js');
    await navigator.serviceWorker.ready;
    if (!navigator.serviceWorker.controller) {
      await new Promise((ok) => navigator.serviceWorker.addEventListener('controllerchange', ok, { once: true }));
    }
    const hitungMp3 = async () =>
      (await (await caches.open('hafalan-juz30-audio-v1')).keys())
        .filter((r) => r.url.endsWith('.mp3')).length;
    const tersimpanAwal = await hitungMp3();
    const minta = async (range) => {
      const r = await fetch('/tests/fixtures/audio.mp3', range ? { headers: { Range: range } } : {});
      return { status: r.status, rentang: r.headers.get('content-range'), panjang: (await r.arrayBuffer()).byteLength };
    };
    return {
      tersimpanAwal, utuh: await minta(), awal: await minta('bytes=0-1'),
      sisa: await minta('bytes=100-'), akhir: await minta('bytes=-50'), lewat: await minta('bytes=99999999-'),
      tersimpanAkhir: await hitungMp3(),
    };
  });
  const total = hasil.utuh.panjang;
  assert.equal(hasil.tersimpanAwal, 0, 'audio tidak boleh ikut precache');
  assert.equal(hasil.tersimpanAkhir, 1, 'audio disimpan setelah diputar');
  assert.equal(hasil.utuh.status, 200);
  assert.deepEqual(hasil.awal, { status: 206, rentang: `bytes 0-1/${total}`, panjang: 2 });
  assert.deepEqual(hasil.sisa, { status: 206, rentang: `bytes 100-${total - 1}/${total}`, panjang: total - 100 });
  assert.deepEqual(hasil.akhir, { status: 206, rentang: `bytes ${total - 50}-${total - 1}/${total}`, panjang: 50 });
  assert.equal(hasil.lewat.status, 416);
});

test('service worker: berkas surah data/full di cache tetap, selamat saat versi naik dan saat offline', async (t) => {
  const context = await browser.newContext();
  t.after(() => context.close());
  const page = await context.newPage();
  await page.goto(`${url}manifest.json`);
  const online = await page.evaluate(async () => {
    await navigator.serviceWorker.register('/sw.js');
    await navigator.serviceWorker.ready;
    if (!navigator.serviceWorker.controller) {
      await new Promise((ok) => navigator.serviceWorker.addEventListener('controllerchange', ok, { once: true }));
    }
    const shell = await caches.open('hafalan-juz30-cache-v61');
    const full = await caches.open('hafalan-juz30-surah-v1');
    const r = await fetch('/data/full/surah-001.json');
    const isi = await r.json();
    const shellPunya = (await shell.keys()).filter((req) => req.url.includes('/data/full/')).length;
    const fullPunya = (await full.keys()).filter((req) => req.url.includes('/data/full/surah-001.json')).length;
    // Simulasi CACHE_NAME naik: cache shell lama dihapus oleh activate; cache surah harus tetap.
    await caches.delete('hafalan-juz30-cache-v61');
    return { status: r.status, nama: isi.surah[0].nama, shellPunya, fullPunya, sisa: await caches.keys() };
  });
  assert.equal(online.status, 200);
  assert.equal(online.nama, 'Al-Fatihah');
  assert.equal(online.shellPunya, 0, 'data/full tidak masuk cache shell');
  assert.equal(online.fullPunya, 1, 'data/full masuk cache surah sendiri');
  assert.ok(online.sisa.includes('hafalan-juz30-surah-v1'), 'cache surah selamat');

  await context.setOffline(true);
  const offline = await page.evaluate(async () => {
    const ada = await fetch('/data/full/surah-001.json');
    const belum = await fetch('/data/full/surah-077.json');
    return { ada: ada.status, nama: (await ada.json()).surah[0].nama, belum: belum.status };
  });
  assert.equal(offline.ada, 200, 'berkas yang pernah diunduh tetap tersedia saat offline');
  assert.equal(offline.nama, 'Al-Fatihah');
  assert.equal(offline.belum, 503, 'berkas yang belum diunduh menjawab 503');
});

test('MP-09: petunjuk Warna Tajwid di latihan Dampingi membuka Pengaturan di bagian itu (2 ketukan)', async (t) => {
  const a = await buka(t, {}, { mode: 'baca', presetAnak: 'dampingi', activeSurahId: 'an-nas' });
  await a.lanjut();
  await a.page.waitForFunction(() => document.body.dataset.view === 'latihan');
  assert.equal(await a.page.isVisible('#petunjuk-tajwid'), true);
  assert.match(await a.page.textContent('#petunjuk-tajwid'), /Warna Tajwid diatur di Pengaturan/);
  // Bawaan Dampingi tetap mati.
  assert.equal(await a.page.getAttribute('html', 'data-tajwid'), 'off');
  assert.equal(await a.page.getAttribute('#setting-tajwid [data-tajwid="on"]', 'aria-pressed'), 'false');

  await a.page.setViewportSize({ width: 360, height: 800 });
  const kotak = await a.page.evaluate(() => {
    const el = document.getElementById('petunjuk-tajwid');
    const r = el.getBoundingClientRect();
    return { lebar: r.width, tinggi: r.height, kiri: r.left, kanan: r.right, overflow: document.documentElement.scrollWidth - innerWidth };
  });
  assert.ok(kotak.tinggi >= 44, 'petunjuk cukup tinggi untuk disentuh');
  assert.ok(kotak.kiri >= 0 && kotak.kanan <= 360, 'petunjuk utuh di 360px');
  assert.equal(kotak.overflow, 0);

  await a.page.click('#petunjuk-tajwid');
  await a.page.waitForFunction(() => document.body.dataset.view === 'daftar');
  const baris = await a.page.evaluate(() => {
    const row = document.getElementById('setting-tajwid');
    const r = row.getBoundingClientRect();
    return {
      terlihat: r.top >= 0 && r.bottom <= innerHeight,
      fokus: document.activeElement === row,
      sorot: row.classList.contains('is-sorot'),
      tajwid: document.getElementById('setting-tajwid').textContent.includes('Warna Tajwid'),
    };
  });
  assert.equal(baris.tajwid, true);
  assert.equal(baris.terlihat, true, 'baris Warna Tajwid masuk layar');
  assert.equal(baris.fokus, true, 'fokus ke baris Warna Tajwid');
  assert.equal(baris.sorot, true, 'baris Warna Tajwid disorot');

  // Ketukan kedua: nyalakan Warna Tajwid.
  await a.page.click('#setting-tajwid [data-tajwid="on"]');
  assert.equal(await a.page.getAttribute('html', 'data-tajwid'), 'on');
  assert.equal((await a.simpanan()).tajwidColors, true);

  // Mengetuk Pengaturan lagi kembali ke latihan (bukan ke rak).
  await a.page.click('button[data-view="daftar"]');
  await a.page.waitForFunction(() => document.body.dataset.view === 'latihan');
});

test('MP-09: petunjuk Warna Tajwid tidak tampil di mode Mandiri', async (t) => {
  const a = await buka(t, {}, { mode: 'baca', presetAnak: 'mandiri', activeSurahId: 'an-nas' });
  await a.lanjut();
  await a.page.waitForFunction(() => document.body.dataset.view === 'latihan');
  assert.equal(await a.page.isVisible('#petunjuk-tajwid'), false);
});

test('MP-19: petunjuk Warna Tajwid pindah ke bawah pilihan kata; posisi pilihan kata seperti v61', async (t) => {
  const a = await buka(t, {}, { mode: 'susun', presetAnak: 'dampingi', activeSurahId: 'an-nas' });
  await a.page.setViewportSize({ width: 360, height: 740 });
  await a.lanjut();
  await a.page.waitForFunction(() => document.body.dataset.view === 'latihan');
  await a.page.waitForTimeout(300);
  const ukur = await a.page.evaluate(() => {
    const r = (id) => {
      const el = document.getElementById(id);
      if (!el) return null;
      const b = el.getBoundingClientRect();
      return { top: Math.round(b.top), bottom: Math.round(b.bottom) };
    };
    return { options: r('options-section'), hint: r('petunjuk-tajwid'), overflow: document.documentElement.scrollWidth - innerWidth };
  });
  // Posisi pilihan kata harus sama dengan v61 (sebelum petunjuk ditambahkan di atas).
  assert.equal(ukur.options.top, 664, 'pilihan kata kembali ke posisi v61');
  assert.equal(ukur.overflow, 0);
  assert.ok(ukur.hint, 'petunjuk ada');
  assert.ok(ukur.hint.top >= ukur.options.bottom, 'petunjuk di bawah pilihan kata');
  assert.equal(await a.page.isVisible('#petunjuk-tajwid'), true);
});

test('MP-22: "Yang baru" di Pengaturan tertutup sejak awal, tanpa pop-up atau tombol di Beranda', async (t) => {
  const a = await buka(t, {}, { mode: 'baca', presetAnak: 'dampingi', activeSurahId: 'an-nas' });
  await a.page.setViewportSize({ width: 360, height: 740 });
  assert.equal(await a.page.getAttribute('#changelog', 'open'), null, 'tertutup sejak awal');
  assert.equal(await a.page.isVisible('#changelog .changelog-daftar'), false);
  assert.equal((await a.page.textContent('#changelog summary')).trim(), 'Yang baru');
  // Tidak ada tombol/pop-up changelog di Beranda.
  assert.equal(await a.page.locator('#rak-mushaf #changelog, #rak-mushaf .changelog').count(), 0);
  assert.equal(await a.page.locator('.modal-backdrop:not([hidden])').count(), 0);
  // Bisa dibuka-tutup di Pengaturan.
  await a.page.click('button[data-view="daftar"]');
  await a.page.waitForFunction(() => document.body.dataset.view === 'daftar');
  await a.page.click('#changelog summary');
  assert.equal(await a.page.getAttribute('#changelog', 'open'), '');
  assert.equal(await a.page.isVisible('#changelog .changelog-daftar'), true);
  await a.page.click('#changelog summary');
  assert.equal(await a.page.getAttribute('#changelog', 'open'), null);
});

test('MP-22: isi "Yang baru" terbaca utuh di 360px, bahasa orang tua, bisa dibuka saat offline', async (t) => {
  const a = await buka(t, {}, { mode: 'baca', presetAnak: 'dampingi', activeSurahId: 'an-nas' });
  await a.page.setViewportSize({ width: 360, height: 740 });
  await a.page.click('button[data-view="daftar"]');
  await a.page.waitForFunction(() => document.body.dataset.view === 'daftar');
  await a.page.evaluate(() => document.getElementById('changelog').open = true);

  const judul = await a.page.$$eval('#changelog .changelog-tanggal', (els) => els.map((e) => e.textContent.trim()));
  assert.deepEqual(judul, ['27 Desember 2026', '26 Desember 2026', '25 Desember 2026'], 'tiap tanggal jadi judul kecil');
  const isi = await a.page.$$eval('#changelog .changelog-poin li', (els) => els.map((e) => e.textContent.trim()));
  assert.deepEqual(isi, [
    'Pilih pengguna di awal: anak atau dewasa',
    'Bintang latihan tidak hilang lagi saat ayat diulang',
    'Tombol Dengar langsung memutar, tanpa unduh dulu',
    'Kirim masukan langsung dari aplikasi',
    'Bagikan aplikasi ke teman',
    'Perbaikan aplikasi yang tidak bereaksi',
    'Tanda waqaf tampil utuh saat Warna Tajwid menyala',
    'Susun memberi tahu kalau ada kata dari ayat lain',
    'Audio ayat bisa diulang otomatis',
    'Tombol Dengar dan Susun lebih besar di Beranda',
    'Warna tajwid lebih mudah ditemukan',
    'Tombol pasang aplikasi diperbaiki',
    'Nama surah lebih jelas',
    'Ayat yang pernah salah masuk daftar ulang',
    'Nyawa tidak penuh lagi saat pindah ayat',
  ], 'tiap poin jadi baris daftar sendiri');
  const gabungan = [...judul, ...isi].join(' ');
  assert.equal(/[\[\]]/.test(gabungan), false, 'tidak ada tanda kurung siku');
  for (const istilah of ['cache', 'MP-', 'v6', 'commit', 'Claude', 'Duet', 'teknis']) {
    assert.equal(gabungan.toLowerCase().includes(istilah.toLowerCase()), false, `tanpa istilah ${istilah}`);
  }

  const ukur = await a.page.evaluate(() => {
    const lis = [...document.querySelectorAll('#changelog .changelog-tanggal, #changelog .changelog-poin li')];
    return {
      overflow: document.documentElement.scrollWidth - innerWidth,
      utuh: lis.every((el) => el.scrollWidth <= el.clientWidth && el.getBoundingClientRect().right <= 360),
      html: document.getElementById('changelog').textContent.includes('['),
    };
  });
  assert.equal(ukur.html, false, 'tanpa tanda kurung siku');
  assert.equal(ukur.overflow, 0);
  assert.equal(ukur.utuh, true, 'teks utuh di 360px');

  // Bisa dibuka-tutup tanpa jaringan (tidak memuat berkas apa pun).
  await a.page.context().setOffline(true);
  await a.page.click('#changelog summary');
  assert.equal(await a.page.getAttribute('#changelog', 'open'), null);
  await a.page.click('#changelog summary');
  assert.equal(await a.page.getAttribute('#changelog', 'open'), '');
  assert.equal(await a.page.isVisible('#changelog .changelog-daftar'), true);
});

const PASANG_ANDROID = ['Instal aplikasi', 'Tambahkan ke layar utama', '⋮'];

test('MP-21: tombol Download aplikasi tampil dan ketukan tanpa deferredPrompt membuka panduan Android', async (t) => {
  const a = await buka(t, {}, { mode: 'baca', presetAnak: 'dampingi', activeSurahId: 'an-nas' });
  // Tombol topbar benar-benar terlihat (hidden mengalahkan display CSS).
  const tampil = await a.page.evaluate(() => {
    const el = document.getElementById('btn-install-top');
    return { hidden: el.hidden, display: getComputedStyle(el).display };
  });
  assert.equal(tampil.hidden, false);
  assert.notEqual(tampil.display, 'none');
  assert.equal(await a.page.isVisible('#btn-install-top'), true);

  // Tanpa deferredPrompt → modal panduan Android.
  await a.page.click('#btn-install-top');
  await a.page.waitForFunction(() => !document.getElementById('ios-install-modal').hidden);
  assert.equal((await a.page.textContent('#ios-modal-title')).trim(), 'Pasang di Android');
  const langkah = await a.page.$$eval('#ios-modal-steps li', (els) => els.map((e) => e.textContent));
  for (const bagian of PASANG_ANDROID) {
    assert.ok(langkah.some((t) => t.includes(bagian)), `panduan menyebut ${bagian}`);
  }
  await a.page.click('#btn-close-ios-modal');
  assert.equal(await a.page.evaluate(() => document.getElementById('ios-install-modal').hidden), true);

  // Tombol Pengaturan juga membuka panduan, dan ketukan kedua setelah ditutup tetap bereaksi.
  await a.page.click('button[data-view="daftar"]');
  await a.page.waitForFunction(() => document.body.dataset.view === 'daftar');
  assert.equal(await a.page.isVisible('#btn-install-pwa'), true);
  await a.page.click('#btn-install-pwa');
  await a.page.waitForFunction(() => !document.getElementById('ios-install-modal').hidden);
  await a.page.waitForTimeout(450); // beri jeda guard ketukan ganda
  await a.page.keyboard.press('Escape');
  await a.page.waitForFunction(() => document.getElementById('ios-install-modal').hidden);
  await a.page.click('button[data-view="daftar"]');
  await a.page.waitForFunction(() => document.body.dataset.view !== 'daftar');
  await a.page.waitForTimeout(450);
  await a.page.click('#btn-install-top');
  await a.page.waitForFunction(() => !document.getElementById('ios-install-modal').hidden);
  assert.equal((await a.page.textContent('#ios-modal-title')).trim(), 'Pasang di Android');
});

test('MP-21: deferredPrompt dipanggil sekali; ketukan berikutnya membuka panduan; appinstalled menyembunyikan tombol', async (t) => {
  const a = await buka(t, {}, { mode: 'baca', presetAnak: 'dampingi', activeSurahId: 'an-nas' });
  await a.page.evaluate(() => {
    window.__promptCalls = 0;
    const ev = new Event('beforeinstallprompt', { cancelable: true });
    ev.prompt = () => {
      window.__promptCalls += 1;
      return Promise.resolve();
    };
    ev.userChoice = Promise.resolve({ outcome: 'dismissed' });
    window.dispatchEvent(ev);
  });

  // Ketukan pertama: prompt() sekali, modal panduan tidak dibuka.
  await a.page.click('#btn-install-top');
  await a.page.waitForFunction(() => window.__promptCalls === 1);
  assert.equal(await a.page.evaluate(() => document.getElementById('ios-install-modal').hidden), true);
  assert.equal(await a.page.isVisible('#btn-install-top'), true, 'tombol tetap tampil sebelum terpasang');

  // Ketukan kedua setelah jendela pasang ditutup: tidak memanggil prompt() lagi.
  await a.page.click('#btn-install-top');
  await a.page.waitForFunction(() => !document.getElementById('ios-install-modal').hidden);
  assert.equal(await a.page.evaluate(() => window.__promptCalls), 1);
  assert.equal((await a.page.textContent('#ios-modal-title')).trim(), 'Pasang di Android');
  await a.page.click('#btn-close-ios-modal');

  // Setelah terpasang, kedua tombol hilang.
  await a.page.evaluate(() => window.dispatchEvent(new Event('appinstalled')));
  const sesudah = await a.page.evaluate(() => {
    const ids = ['btn-install-top', 'btn-install-pwa'];
    return ids.map((id) => {
      const el = document.getElementById(id);
      return { id, hidden: el.hidden, display: getComputedStyle(el).display };
    });
  });
  for (const b of sesudah) {
    assert.equal(b.hidden, true, `${b.id} hidden`);
    assert.equal(b.display, 'none', `${b.id} benar-benar hilang`);
  }
});

test('MP-21: panduan iPhone/iPad memakai tombol Bagikan → Tambah ke Layar Utama', async (t) => {
  const context = await browser.newContext({
    viewport: { width: 390, height: 780 },
    userAgent:
      'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1',
  });
  t.after(() => context.close());
  const page = await context.newPage();
  page.setDefaultTimeout(10_000);
  await page.addInitScript(([k, s]) => {
    if (sessionStorage.getItem('__seeded__')) return;
    sessionStorage.setItem('__seeded__', '1');
    localStorage.setItem(k, JSON.stringify(s));
  }, [KEY, { activeSurahId: 'an-nas', mode: 'baca', pengenalanSelesai: true, presetAnak: 'dampingi' }]);
  await page.goto(url);
  await page.waitForSelector('#workspace:not([hidden])');
  assert.equal(await page.isVisible('#btn-install-top'), true);
  await page.click('#btn-install-top');
  await page.waitForFunction(() => !document.getElementById('ios-install-modal').hidden);
  assert.equal((await page.textContent('#ios-modal-title')).trim(), 'Pasang di iPhone atau iPad');
  const langkah = await page.$$eval('#ios-modal-steps li', (els) => els.map((e) => e.textContent));
  assert.ok(langkah.some((t) => t.includes('Bagikan')), 'menyebut tombol Bagikan');
  assert.ok(langkah.some((t) => t.includes('Tambah ke Layar Utama')), 'menyebut Tambah ke Layar Utama');
  assert.ok(langkah.every((t) => !/Safari/.test(t)), 'tidak hanya menyebut Safari');
});

test('MP-21: pada mode standalone (sudah terpasang) tombol install tidak tampil', async (t) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 780 } });
  t.after(() => context.close());
  const page = await context.newPage();
  page.setDefaultTimeout(10_000);
  await page.addInitScript(([k, s]) => {
    if (sessionStorage.getItem('__seeded__')) return;
    sessionStorage.setItem('__seeded__', '1');
    localStorage.setItem(k, JSON.stringify(s));
    const asli = window.matchMedia.bind(window);
    window.matchMedia = (q) =>
      q === '(display-mode: standalone)'
        ? { matches: true, media: q, addEventListener() {}, removeEventListener() {} }
        : asli(q);
  }, [KEY, { activeSurahId: 'an-nas', mode: 'baca', pengenalanSelesai: true, presetAnak: 'dampingi' }]);
  await page.goto(url);
  await page.waitForSelector('#workspace:not([hidden])');
  const hasil = await page.evaluate(() =>
    ['btn-install-top', 'btn-install-pwa'].map((id) => {
      const el = document.getElementById(id);
      return { id, hidden: el.hidden, display: getComputedStyle(el).display };
    })
  );
  for (const b of hasil) {
    assert.equal(b.hidden, true, `${b.id} hidden`);
    assert.equal(b.display, 'none', `${b.id} tidak tampil di standalone`);
  }
});

const KOTAK_BERANDA = (ids) => {
  const overflow = document.documentElement.scrollWidth - innerWidth;
  return {
    overflow,
    tombol: ids.map((id) => {
      const el = document.getElementById(id);
      const r = el.getBoundingClientRect();
      return {
        id,
        lebar: r.width,
        tinggi: r.height,
        kiri: r.left,
        kanan: r.right,
        atas: r.top,
        bawah: r.bottom,
        utuh: r.top >= 0 && r.bottom <= innerHeight,
        teksCukup: el.scrollWidth <= el.clientWidth,
      };
    }),
  };
};

test('MP-10: Beranda Dampingi hanya menampilkan Dengar & Susun; membuka ayat yang terakhir dibuka (bawaan An-Nas ayat 1)', async (t) => {
  const a = await buka(t, {}, { mode: 'baca', presetAnak: 'dampingi', activeSurahId: 'an-nas', activeAyahIndex: 0 });
  await a.page.setViewportSize({ width: 360, height: 800 });
  await a.page.evaluate(() => window.scrollTo(0, 0));
  assert.equal(await a.page.isVisible('#btn-home-dengar'), true);
  assert.equal(await a.page.isVisible('#btn-home-susun'), true);
  assert.equal(await a.page.isVisible('#btn-home-uji'), false, 'Uji tidak tampil di Dampingi');
  assert.equal((await a.page.textContent('#btn-home-dengar .btn-home-latihan-aksi')).trim(), 'Dengar');
  assert.equal((await a.page.textContent('#btn-home-susun .btn-home-latihan-aksi')).trim(), 'Susun');

  const kotak = await a.page.evaluate(KOTAK_BERANDA, ['btn-home-dengar', 'btn-home-susun']);
  assert.equal(kotak.overflow, 0, 'tidak meluber di 360px');
  for (const b of kotak.tombol) {
    assert.ok(b.tinggi >= 44, `${b.id} cukup besar`);
    assert.ok(b.lebar >= 44, `${b.id} cukup lebar`);
    assert.ok(b.kiri >= 0 && b.kanan <= 360, `${b.id} utuh di 360px`);
    assert.equal(b.utuh, true, `${b.id} terlihat utuh di layar awal`);
    assert.equal(b.teksCukup, true, `${b.id} teks tidak terpotong`);
  }

  // Dengar → mode Baca, ayat yang terakhir dibuka, dan audio langsung memutar (A2).
  await a.page.route('**/*.mp3', (r) =>
    r.fulfill({ status: 200, contentType: 'audio/mpeg', body: AUDIO_MP3 })
  );
  await a.page.click('#btn-home-dengar');
  await a.page.waitForFunction(() =>
    document.body.dataset.view === 'latihan' &&
    document.querySelector('.mode-btn.is-active')?.dataset.mode === 'baca' &&
    /An-Nas/.test(document.getElementById('surah-title').textContent) &&
    /Ayat 1\/6/.test(document.getElementById('ayah-position').textContent)
  );
  await a.page.waitForFunction(() => {
    const audio = document.getElementById('audio-ayah');
    return !audio.paused && audio.currentTime > 0;
  });
  assert.equal((await a.page.textContent('#dengar-label')).trim(), 'Hentikan');
  const s = await a.page.evaluate(() => JSON.parse(localStorage.getItem('hafalan_juz30_state_v2')));
  assert.deepEqual(s.ayatTerakhir, { surahId: 'an-nas', nomor: 1, index: 0 });

  // Susun → mode Susun, ayat yang sama.
  await a.page.click('.btn-ke-rak');
  await a.page.waitForFunction(() => document.body.dataset.view === 'rak');
  await a.page.evaluate(() => window.scrollTo(0, 0));
  await a.page.click('#btn-home-susun');
  await a.page.waitForFunction(() =>
    document.body.dataset.view === 'latihan' &&
    document.querySelector('.mode-btn.is-active')?.dataset.mode === 'susun' &&
    /Ayat 1\/6/.test(document.getElementById('ayah-position').textContent)
  );
});

test('MP-10: Beranda Mandiri menampilkan Dengar, Susun, Uji dan masing-masing membuka latihan yang benar', async (t) => {
  const a = await buka(t, {}, { mode: 'baca', presetAnak: 'mandiri', activeSurahId: 'an-nas', activeAyahIndex: 0 });
  await a.page.route('**/*.mp3', (r) =>
    r.fulfill({ status: 200, contentType: 'audio/mpeg', body: AUDIO_MP3 })
  );
  await a.page.setViewportSize({ width: 360, height: 800 });
  await a.page.evaluate(() => window.scrollTo(0, 0));
  const ids = ['btn-home-dengar', 'btn-home-susun', 'btn-home-uji'];
  for (const id of ids) assert.equal(await a.page.isVisible(`#${id}`), true, `${id} tampil di Mandiri`);
  assert.equal((await a.page.textContent('#btn-home-uji .btn-home-latihan-aksi')).trim(), 'Uji');

  const kotak = await a.page.evaluate(KOTAK_BERANDA, ids);
  assert.equal(kotak.overflow, 0, 'tidak meluber di 360px');
  for (const b of kotak.tombol) {
    assert.ok(b.tinggi >= 44, `${b.id} cukup besar`);
    assert.ok(b.lebar >= 44, `${b.id} cukup lebar`);
    assert.ok(b.kiri >= 0 && b.kanan <= 360, `${b.id} utuh di 360px`);
    assert.equal(b.teksCukup, true, `${b.id} teks tidak terpotong`);
  }

  for (const [id, mode] of [['btn-home-dengar', 'baca'], ['btn-home-susun', 'susun'], ['btn-home-uji', 'uji']]) {
    await a.page.evaluate(() => window.scrollTo(0, 0));
    await a.page.click(`#${id}`);
    await a.page.waitForFunction((m) =>
      document.body.dataset.view === 'latihan' &&
      document.querySelector('.mode-btn.is-active')?.dataset.mode === m &&
      /Ayat 1\/6/.test(document.getElementById('ayah-position').textContent),
    mode);
    // Hanya tombol Dengar yang memutar audio (A2); Susun dan Uji tetap sunyi.
    if (mode === 'baca') {
      await a.page.waitForFunction(() => {
        const audio = document.getElementById('audio-ayah');
        return !audio.paused && audio.currentTime > 0;
      });
    } else {
      assert.equal(await a.page.evaluate(() => document.getElementById('audio-ayah').paused), true);
    }
    await a.page.click('.btn-ke-rak');
    await a.page.waitForFunction(() => document.body.dataset.view === 'rak');
  }
});

/** Alur nyata: buka Al-Fatihah dari Juz 1, maju ke ayat 2, lalu kembali ke Beranda. */
async function bukaAlFatihahAyat2LewatUi(a) {
  await a.page.click('.juz-kartu[data-juz="1"]');
  await a.page.waitForSelector('.buku[data-surah="al-fatihah"]');
  await a.page.click('.buku[data-surah="al-fatihah"]');
  await a.page.waitForFunction(() =>
    document.body.dataset.view === 'latihan' &&
    /Al-Fatihah/.test(document.getElementById('surah-title').textContent) &&
    /Ayat 1\/7/.test(document.getElementById('ayah-position').textContent)
  );
  await a.page.click('#btn-next-ayah');
  await a.page.waitForFunction(() => /Ayat 2\/7/.test(document.getElementById('ayah-position').textContent));
  await a.page.click('.btn-ke-rak');
  await a.page.waitForFunction(() => document.body.dataset.view === 'rak');
  await a.page.evaluate(() => window.scrollTo(0, 0));
  const s = await a.page.evaluate(() => JSON.parse(localStorage.getItem('hafalan_juz30_state_v2')));
  assert.deepEqual(s.ayatTerakhir, { surahId: 'al-fatihah', nomor: 2, index: 1 });
}

async function cekTombolAyat2(a, id, mode) {
  await a.page.evaluate(() => window.scrollTo(0, 0));
  await a.page.click(`#${id}`);
  await a.page.waitForFunction((m) =>
    document.body.dataset.view === 'latihan' &&
    document.querySelector('.mode-btn.is-active')?.dataset.mode === m &&
    /Al-Fatihah/.test(document.getElementById('surah-title').textContent) &&
    /Ayat 2\/7/.test(document.getElementById('ayah-position').textContent),
  mode);
  if (mode === 'baca') {
    await a.page.waitForFunction(() => {
      const audio = document.getElementById('audio-ayah');
      return !audio.paused && audio.currentTime > 0;
    });
  } else {
    assert.equal(await a.page.evaluate(() => document.getElementById('audio-ayah').paused), true);
  }
  await a.page.click('.btn-ke-rak');
  await a.page.waitForFunction(() => document.body.dataset.view === 'rak');
}

async function muatUlangKeBeranda(a) {
  await a.page.reload();
  await a.page.waitForSelector('#workspace:not([hidden])');
  await a.page.waitForTimeout(300);
  if ((await a.page.getAttribute('body', 'data-view')) !== 'rak') {
    await a.page.click('.btn-ke-rak');
    await a.page.waitForFunction(() => document.body.dataset.view === 'rak');
  }
  await a.page.evaluate(() => window.scrollTo(0, 0));
}

for (const [label, preset, tombol] of [
  ['Mandiri', 'mandiri', [['btn-home-dengar', 'baca'], ['btn-home-susun', 'susun'], ['btn-home-uji', 'uji']]],
  ['Dampingi', 'dampingi', [['btn-home-dengar', 'baca'], ['btn-home-susun', 'susun']]],
]) {
  test(`MP-10: ${label} — setelah membuka Al-Fatihah ayat 2, tombol Beranda membuka Al-Fatihah ayat 2 (sebelum & sesudah muat ulang)`, async (t) => {
    const a = await buka(t, {}, {
      mode: 'baca',
      presetAnak: preset,
      activeSurahId: 'an-nas',
      activeAyahIndex: 0,
      surahDiunduh: ['al-fatihah'],
    });
    await a.page.route('**/*.mp3', (r) =>
      r.fulfill({ status: 200, contentType: 'audio/mpeg', body: AUDIO_MP3 })
    );
    await bukaAlFatihahAyat2LewatUi(a);
    for (const [id, mode] of tombol) await cekTombolAyat2(a, id, mode);

    // Muat ulang: state ayatTerakhir dibaca dari penyimpanan, hasil tetap ayat 2.
    await muatUlangKeBeranda(a);
    const s = await a.page.evaluate(() => JSON.parse(localStorage.getItem('hafalan_juz30_state_v2')));
    assert.deepEqual(s.ayatTerakhir, { surahId: 'al-fatihah', nomor: 2, index: 1 });
    for (const [id, mode] of tombol) await cekTombolAyat2(a, id, mode);
  });
}

test('MP-10: pengguna baru tanpa riwayat → Dengar, Susun, Uji membuka An-Nas ayat 1', async (t) => {
  const context = await browser.newContext({ viewport: { width: 360, height: 800 } });
  const page = await context.newPage();
  page.setDefaultTimeout(10_000);
  const galat = [];
  page.on('pageerror', (e) => galat.push(e.message));
  t.after(async () => {
    await context.close();
    assert.deepEqual(galat, []);
  });
  await page.goto(url);
  await page.waitForSelector('#workspace:not([hidden])');
  await page.route('**/*.mp3', (r) =>
    r.fulfill({ status: 200, contentType: 'audio/mpeg', body: AUDIO_MP3 })
  );
  if (await page.isVisible('#btn-pengenalan-lewati')) {
    await page.click('#btn-pengenalan-lewati');
    await page.waitForFunction(() => document.getElementById('pengenalan-modal').hidden);
  }

  const cekBaru = async (id, mode) => {
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.click(`#${id}`);
    await page.waitForFunction((m) =>
      document.body.dataset.view === 'latihan' &&
      document.querySelector('.mode-btn.is-active')?.dataset.mode === m &&
      /An-Nas/.test(document.getElementById('surah-title').textContent) &&
      /Ayat 1\/6/.test(document.getElementById('ayah-position').textContent),
    mode);
    if (mode === 'baca') {
      await page.waitForFunction(() => {
        const audio = document.getElementById('audio-ayah');
        return !audio.paused && audio.currentTime > 0;
      });
    } else {
      assert.equal(await page.evaluate(() => document.getElementById('audio-ayah').paused), true);
    }
    await page.click('.btn-ke-rak');
    await page.waitForFunction(() => document.body.dataset.view === 'rak');
  };

  // Bawaan pengguna baru: Dampingi (Dengar & Susun).
  assert.equal(await page.isVisible('#btn-home-dengar'), true);
  assert.equal(await page.isVisible('#btn-home-susun'), true);
  assert.equal(await page.isVisible('#btn-home-uji'), false);
  await cekBaru('btn-home-dengar', 'baca');
  await cekBaru('btn-home-susun', 'susun');

  // Ganti ke Mandiri lewat Pengaturan: Uji muncul dan membuka An-Nas ayat 1.
  await page.click('button[data-view="daftar"]');
  await page.waitForSelector('.latihan-btn[data-lengkap="ya"]:visible');
  await page.click('.latihan-btn[data-lengkap="ya"]');
  await page.click('button[data-view="daftar"]');
  await page.waitForFunction(() => document.body.dataset.view === 'rak');
  assert.equal(await page.isVisible('#btn-home-uji'), true);
  await cekBaru('btn-home-dengar', 'baca');
  await cekBaru('btn-home-susun', 'susun');
  await cekBaru('btn-home-uji', 'uji');
});

test('MP-20: tombol Beranda menampilkan nama surah + ayat tujuan yang sama dengan ayat yang terbuka', async (t) => {
  const a = await buka(t, {}, {
    mode: 'baca',
    presetAnak: 'mandiri',
    activeSurahId: 'an-nas',
    activeAyahIndex: 0,
    surahDiunduh: ['al-fatihah'],
  });
  await a.page.setViewportSize({ width: 360, height: 800 });
  await bukaAlFatihahAyat2LewatUi(a);

  for (const id of ['btn-home-dengar', 'btn-home-susun', 'btn-home-uji']) {
    const label = (await a.page.textContent(`#${id} .btn-home-latihan-target`)).trim();
    assert.equal(label, 'Al-Fatihah · Ayat 2', `${id} menyebut surah dan ayat tujuan`);
    const kotak = await a.page.evaluate((bid) => {
      const el = document.getElementById(bid);
      const r = el.getBoundingClientRect();
      return {
        lebar: r.width,
        tinggi: r.height,
        kiri: r.left,
        kanan: r.right,
        teksCukup: el.scrollWidth <= el.clientWidth,
        overflow: document.documentElement.scrollWidth - innerWidth,
      };
    }, id);
    assert.ok(kotak.lebar >= 44 && kotak.tinggi >= 44, `${id} cukup besar`);
    assert.ok(kotak.kiri >= 0 && kotak.kanan <= 360, `${id} utuh di 360px`);
    assert.equal(kotak.teksCukup, true, `${id} teks utuh di 360px`);
    assert.equal(kotak.overflow, 0);
  }

  // Tujuan tertulis = ayat yang benar-benar terbuka saat tombol diketuk.
  await a.page.click('#btn-home-dengar');
  await a.page.waitForFunction(() =>
    document.body.dataset.view === 'latihan' &&
    /Al-Fatihah/.test(document.getElementById('surah-title').textContent) &&
    /Ayat 2\/7/.test(document.getElementById('ayah-position').textContent)
  );
  await a.page.click('.btn-ke-rak');
  await a.page.waitForFunction(() => document.body.dataset.view === 'rak');
  assert.equal(
    (await a.page.textContent('#btn-home-susun .btn-home-latihan-target')).trim(),
    'Al-Fatihah · Ayat 2'
  );
});

test('MP-20: pengguna baru melihat target bawaan An-Nas · Ayat 1 di Beranda', async (t) => {
  const context = await browser.newContext({ viewport: { width: 360, height: 800 } });
  t.after(() => context.close());
  const page = await context.newPage();
  page.setDefaultTimeout(10_000);
  await page.goto(url);
  await page.waitForSelector('#workspace:not([hidden])');
  if (await page.isVisible('#btn-pengenalan-lewati')) {
    await page.click('#btn-pengenalan-lewati');
    await page.waitForFunction(() => document.getElementById('pengenalan-modal').hidden);
  }
  assert.equal((await page.textContent('#btn-home-dengar .btn-home-latihan-target')).trim(), 'An-Nas · Ayat 1');
  assert.equal((await page.textContent('#btn-home-susun .btn-home-latihan-target')).trim(), 'An-Nas · Ayat 1');
});

const DAMPINGI = {
  presetAnak: 'dampingi', modeLengkap: false, arabicFont: 'jelas', arabicSize: 'lg', tajwidColors: false,
};
const MANDIRI = {
  presetAnak: 'mandiri', modeLengkap: true, arabicFont: 'mushaf', arabicSize: 'md', tajwidColors: true,
};
const bukuTampil = (page) => page.locator('.buku').evaluateAll((el) => el.map((b) => b.dataset.surah));

test('instalasi baru memakai preset Dampingi', async (t) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 780 } });
  t.after(() => context.close());
  const page = await context.newPage();
  await page.goto(url);
  await page.waitForSelector('#workspace:not([hidden])');
  assert.equal(await page.locator('.buku').count(), 6);
  assert.equal(await page.getAttribute('html', 'data-preset'), 'dampingi');
  const s = await page.evaluate((k) => JSON.parse(localStorage.getItem(k)), KEY);
  for (const [k, v] of Object.entries(DAMPINGI)) assert.equal(s[k], v, k);
});

test('rak Dampingi: 6 buku, panduan, dan tombol untuk membuka semua surah', async (t) => {
  const a = await buka(t, {}, { ...DAMPINGI, activeSurahId: 'an-naba' });
  const awal = await bukuTampil(a.page);
  assert.equal(awal.length, 6);
  assert.ok(awal.includes('an-naba'), 'surah Lanjutkan harus ikut tampil');
  assert.match(await a.page.textContent('#rak-info'), /0\/37 surah/);
  assert.equal(await a.tampil('#panduan-pendamping'), true);
  const tombol = a.page.locator('#btn-semua-surah');
  assert.equal(await tombol.textContent(), 'Semua surah');

  for (const jumlah of [6, 37]) {
    if (jumlah === 37) {
      const gulir = await a.page.evaluate(() => {
        document.querySelector('#btn-semua-surah').scrollIntoView({ block: 'end', behavior: 'instant' });
        return window.scrollY;
      });
      await tombol.click();
      await a.page.waitForTimeout(100);
      assert.ok(Math.abs((await a.page.evaluate(() => window.scrollY)) - gulir) < 50, 'layar tidak melompat');
      assert.equal(await tombol.textContent(), 'Tampilkan lebih sedikit');
      assert.equal(await tombol.getAttribute('aria-expanded'), 'true');
    }
    assert.equal(new Set(await bukuTampil(a.page)).size, jumlah);
    for (const width of [320, 360, 390]) {
      await a.page.setViewportSize({ width, height: 780 });
      assert.ok((await a.page.evaluate(() => document.documentElement.scrollWidth)) <= width, `${width}px meluber`);
      for (const s of ['#panduan-pendamping', '#btn-semua-surah']) {
        const b = await a.page.locator(s).boundingBox();
        assert.ok(b.height >= 44 && b.x >= 0 && b.x + b.width <= width, `${s} ${width}px`);
      }
    }
  }
  await tombol.click();
  assert.deepEqual(await bukuTampil(a.page), awal);
});

test('rak Mandiri: 37 buku tanpa panduan dan tanpa tombol semua surah', async (t) => {
  const a = await buka(t, {}, MANDIRI);
  assert.equal(await a.page.locator('.buku').count(), 37);
  assert.equal(await a.tampil('#panduan-pendamping'), false);
  assert.equal(await a.tampil('#btn-semua-surah'), false);
});

test('tombol Mode Anak memasang seluruh preset dan Dengar tetap berfungsi', async (t) => {
  const a = await buka(t, { 1: LAMA }, { ...MANDIRI, mode: 'uji' });
  const periksa = async (preset, buku) => {
    const s = await a.simpanan();
    for (const [k, v] of Object.entries(preset)) assert.equal(s[k], v, k);
    const html = await a.page.evaluate(() => ({ ...document.documentElement.dataset }));
    assert.deepEqual(
      [html.preset, html.arabicFont, html.arabicSize, html.tajwid],
      [preset.presetAnak, preset.arabicFont, preset.arabicSize, preset.tajwidColors ? 'on' : 'off']
    );
    const aktif = await a.page.locator('.latihan-btn[aria-pressed="true"]').allTextContents();
    assert.deepEqual(aktif, [preset === DAMPINGI ? 'Dampingi 5–7' : 'Mandiri 8+']);
    assert.equal(await a.page.locator('.buku').count(), buku);
    assert.equal(s.progress['an-nas'][1].status, 'hafal');
  };
  await periksa(MANDIRI, 37);

  await a.page.click('button[data-view="daftar"]');
  await a.page.click('.latihan-btn[data-lengkap="tidak"]');
  await periksa(DAMPINGI, 6);
  assert.equal((await a.simpanan()).mode, 'susun');
  for (const width of [320, 360, 390]) {
    await a.page.setViewportSize({ width, height: 780 });
    assert.ok((await a.page.evaluate(() => document.documentElement.scrollWidth)) <= width, `Pengaturan ${width}px meluber`);
    const kecil = await a.page.evaluate(() => [...document.querySelectorAll('button')]
      .filter((b) => b.offsetWidth && (b.offsetHeight < 44 || b.scrollWidth > b.clientWidth)).map((b) => b.textContent.trim()));
    assert.deepEqual(kecil, [], `tombol kekecilan atau terpotong di ${width}px`);
  }

  await a.page.click('.btn-ke-rak');
  await a.page.click('.buku[data-surah="an-nas"]');
  await siapkanAudio(a.page);
  await layaniMp3(a.page);
  await a.page.click('#btn-dengar');
  await sedangMemutar(a.page);

  await a.page.click('button[data-view="daftar"]');
  await a.page.click('.latihan-btn[data-lengkap="ya"]');
  await periksa(MANDIRI, 37);
});

test('pengenalan tampil sekali lalu bisa dibuka ulang dari Pengaturan', async (t) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 780 } });
  const page = await context.newPage();
  page.setDefaultTimeout(10_000);
  const galat = [];
  page.on('pageerror', (e) => galat.push(e.message));
  t.after(async () => {
    await context.close();
    assert.deepEqual(galat, []);
  });

  await page.goto(url);
  await page.waitForSelector('#pengenalan-modal:not([hidden])');
  assert.match(await page.textContent('#pengenalan-langkah'), /Langkah 1 dari 3/);
  assert.equal(await page.locator('.pengenalan-titik.is-aktif').count(), 1);
  assert.equal(await page.locator('#btn-pengenalan-kembali').isVisible(), false);
  // Kartu pertama memilih pengguna (anak/dewasa); tombol Lanjut baru muncul di kartu berikutnya.
  assert.equal(await page.locator('#btn-pengenalan-lanjut').isVisible(), false);

  await page.click('.pengenalan-pilihan-btn[data-preset="dampingi"]');
  assert.match(await page.textContent('#pengenalan-langkah'), /Langkah 2 dari 3/);
  await page.click('#btn-pengenalan-kembali');
  assert.match(await page.textContent('#pengenalan-langkah'), /Langkah 1 dari 3/);

  await page.click('.pengenalan-pilihan-btn[data-preset="dampingi"]');
  await page.click('#btn-pengenalan-lanjut');
  assert.equal(await page.textContent('#btn-pengenalan-lanjut'), 'Mulai');
  await page.click('#btn-pengenalan-lanjut');
  assert.equal(await page.locator('#pengenalan-modal').isVisible(), false);
  assert.equal(
    await page.evaluate((k) => JSON.parse(localStorage.getItem(k)).pengenalanSelesai, KEY),
    true
  );

  await page.reload();
  await page.waitForSelector('#workspace:not([hidden])');
  assert.equal(await page.locator('#pengenalan-modal').isVisible(), false, 'tidak tampil lagi setelah selesai');

  await page.click('button[data-view="daftar"]');
  await page.click('#btn-cara-pakai');
  await page.waitForSelector('#pengenalan-modal:not([hidden])');
  assert.match(await page.textContent('#pengenalan-langkah'), /Langkah 1 dari 3/);
  await page.click('#btn-pengenalan-lewati');
  assert.equal(await page.locator('#pengenalan-modal').isVisible(), false);
});

test('Dampingi menyembunyikan hati dan Diulang, umpan balik dan Dengar tetap ada', async (t) => {
  const a = await buka(t, {}, { ...DAMPINGI, mode: 'susun' });
  await a.lanjut();
  for (const mode of ['susun', 'baca']) {
    await a.page.click(`.mode-btn[data-mode="${mode}"]`);
    assert.equal(await a.tampil('#lives-indicator'), false, mode);
    assert.equal(await a.tampil('#btn-repeat'), false, mode);
    assert.equal(await a.tampil('#btn-dengar'), true, mode);
    assert.equal(await a.tampil('#game-feedback'), mode === 'susun');
    for (const width of [320, 360, 390]) {
      await a.page.setViewportSize({ width, height: 780 });
      assert.ok((await a.page.evaluate(() => document.documentElement.scrollWidth)) <= width, `${mode} ${width}px meluber`);
    }
  }
});

test('MP-31: Susun memberi tahu ada kata dari ayat lain sebelum kata pertama dipilih', async (t) => {
  const a = await buka(t, {}, { mode: 'susun' });
  await a.page.setViewportSize({ width: 360, height: 740 });
  await a.lanjut();
  const ukur = () =>
    a.page.evaluate(() => {
      const info = document.getElementById('susun-pengecoh');
      const kotak = info.getBoundingClientRect();
      const bank = document.getElementById('options-bank').getBoundingClientRect();
      const bagian = document.getElementById('options-section').getBoundingClientRect();
      return {
        teks: info.textContent,
        tampil: !info.hidden && kotak.height > 0,
        tinggi: Math.round(kotak.height),
        diAtasKata: kotak.bottom <= bank.top,
        jarakKata: Math.round(bank.top - bagian.top),
        meluber: document.documentElement.scrollWidth - innerWidth,
      };
    });
  const awal = await ukur();
  assert.equal(awal.teks, 'Awas, ada 1 kata dari ayat lain.');
  assert.equal(awal.tampil, true);
  assert.equal(awal.diAtasKata, true);
  assert.ok(awal.tinggi <= 20, `satu baris (dapat ${awal.tinggi}px)`);
  assert.equal(awal.meluber, 0);

  // Kata tidak bergeser setelah salah maupun benar.
  await ketukSalah(a.page, 'an-nas', 0, 0);
  assert.deepEqual(await ukur(), awal, 'tetap di tempat setelah salah');
  await susunAyat(a.page, 'an-nas', 0, { sampai: 1 });
  assert.deepEqual(await ukur(), awal, 'tetap di tempat setelah benar');

  // Ayat yang potongannya sudah cukup tidak memakai pengecoh, jadi tanpa keterangan.
  const [surahId, index] = await a.page.evaluate(async () => {
    const data = await (await fetch('./data/juz30-ramah-anak.json')).json();
    for (const s of data.surah) {
      const i = s.ayat.findIndex((ayat) => ayat.potongan.length >= 4);
      if (i >= 0) return [s.id, i];
    }
    return [];
  });
  assert.ok(surahId, 'ada ayat dengan 4 potongan atau lebih');
  const b = await buka(t, {}, { mode: 'susun', activeSurahId: surahId, activeAyahIndex: index });
  await b.lanjut();
  await b.page.waitForSelector('.option-word-btn');
  assert.equal(await b.tampil('#susun-pengecoh'), false);
});

test('MP-33: buka cadangan ikut memulihkan hari latihan, salah hari ini, dan susunan tertunda', async (t) => {
  const kemarin = new Date();
  kemarin.setDate(kemarin.getDate() - 1);
  const dua = (n) => String(n).padStart(2, '0');
  const tglKemarin = `${kemarin.getFullYear()}-${dua(kemarin.getMonth() + 1)}-${dua(kemarin.getDate())}`;
  const a = await buka(t, {}, {
    susunTertunda: { 'al-falaq:1': { placedCount: 1, lives: 2, kesalahan: 1, wrongArab: null } },
    surahDiunduh: ['al-mulk'],
  });
  await a.page.setInputFiles('#input-import-progress', {
    name: 'cadangan.json',
    mimeType: 'application/json',
    buffer: Buffer.from(
      JSON.stringify({
        progres: { 'an-nas': { 2: ULANG } },
        hariLatihan: [tglKemarin, hariLokal()],
        salahHariIni: { 'an-nas:2': { tanggal: hariLokal(), jumlah: 1 } },
        susunTertunda: { 'an-nas:3': { placedCount: 1, lives: 3, kesalahan: 0, wrongArab: null } },
        surahDiunduh: ['yasin'],
      })
    ),
  });
  await a.page.waitForFunction(
    (k) => JSON.parse(localStorage.getItem(k)).progress?.['an-nas']?.['2']?.status === 'ulang',
    KEY
  );
  const s = await a.simpanan();
  assert.deepEqual(s.hariLatihan, [tglKemarin, hariLokal()]);
  assert.deepEqual(s.salahHariIni, { 'an-nas:2': { tanggal: hariLokal(), jumlah: 1 } });
  assert.deepEqual(Object.keys(s.susunTertunda), ['an-nas:3']);
  assert.deepEqual(s.surahDiunduh, ['al-mulk'], 'berkas surah milik HP ini, bukan HP lama');
});
