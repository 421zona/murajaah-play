// Tes UI MP-23 (kartu Kirim masukan) di browser sungguhan.
// Jaringan dipalsukan lewat window.fetch tiruan; tidak ada yang dikirim ke
// alamat asli. Jalankan: npm ci && CHROME_PATH=<chromium> npm run test:ui
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const KEY = 'hafalan_juz30_state_v2';
const ALAMAT = 'https://script.google.com/';
const KETERANGAN =
  'Jangan tulis nama lengkap atau data anak. Versi aplikasi dan jenis HP ikut terkirim.';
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

/** Pasang fetch tiruan untuk alamat kirim; alamat lain diteruskan ke aslinya. */
function tiruanKirim() {
  window.__kirim = [];
  window.__perilaku = 'ok';
  window.__tunda = 0;
  const asli = window.fetch.bind(window);
  window.fetch = async (masukan, opsi = {}) => {
    const alamat = typeof masukan === 'string' ? masukan : String(masukan?.url || masukan);
    if (!alamat.startsWith('https://script.google.com')) return asli(masukan, opsi);
    window.__kirim.push({ isi: opsi.body, tipe: opsi.headers?.['Content-Type'] || null });
    if (window.__tunda) await new Promise((r) => setTimeout(r, window.__tunda));
    const p = window.__perilaku;
    if (p === 'ok') return { text: async () => JSON.stringify({ ok: true }) };
    if (p === 'tolak') return { text: async () => JSON.stringify({ ok: false }) };
    if (p === 'bukanjson') return { text: async () => '<html>galat</html>' };
    throw new TypeError('Failed to fetch');
  };
}

/** Buka aplikasi lalu Pengaturan; semai state sekali per tab. */
async function buka(t, { viewport = { width: 360, height: 900 }, state = {}, init = tiruanKirim } = {}) {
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

test('MP-23: kartu Kirim masukan ada di Pengaturan tepat di bawah tombol Bagikan, isian dan kolom jebakan sesuai spek', async (t) => {
  const { page } = await buka(t);
  // Letak: kartu Kirim masukan datang langsung setelah kartu Bagikan.
  const urutan = await page.evaluate(() => {
    const bagikan = document.getElementById('kartu-bagikan');
    const masukan = document.getElementById('kartu-masukan');
    const kartu = [...document.querySelectorAll('#side-panel .panel-card')];
    const posisi = (el) => {
      const r = el.getBoundingClientRect();
      return { atas: r.top + scrollY, kiri: r.left };
    };
    return {
      ada: Boolean(masukan),
      judul: masukan?.querySelector('.panel-title')?.textContent.trim(),
      setelahBagikan: bagikan.compareDocumentPosition(masukan) & Node.DOCUMENT_POSITION_FOLLOWING,
      tepatDiBawah: posisi(masukan).atas >= posisi(bagikan).atas,
      antar: kartu.indexOf(masukan) - kartu.indexOf(bagikan),
      diBeranda: Boolean(document.querySelector('#rak-mushaf #kartu-masukan')),
    };
  });
  assert.equal(urutan.ada, true);
  assert.equal(urutan.judul, 'Kirim masukan');
  assert.ok(urutan.setelahBagikan, 'letak DOM setelah kartu Bagikan');
  assert.equal(urutan.tepatDiBawah, true);
  assert.equal(urutan.antar, 1, 'kartu tepat setelah kartu Bagikan');
  assert.equal(urutan.diBeranda, false, 'tidak di Beranda');

  const isian = await page.evaluate(() => {
    const nama = document.getElementById('masukan-nama');
    const isi = document.getElementById('masukan-isi');
    const ket = document.getElementById('masukan-keterangan');
    const jebakan = document.getElementById('masukan-jebakan');
    const jebakanKotak = jebakan.closest('.masukan-jebakan');
    const menonjol = [...document.querySelectorAll('#kartu-masukan *')].concat(jebakan);
    return {
      nama: { tag: nama.tagName, maks: nama.getAttribute('maxlength'), label: document.querySelector('label[for="masukan-nama"]')?.textContent.trim() },
      isi: { tag: isi.tagName, maks: isi.getAttribute('maxlength'), wajib: isi.hasAttribute('required'), label: document.querySelector('label[for="masukan-isi"]')?.textContent.trim() },
      keterangan: ket.textContent.replace(/\s+/g, ' ').trim(),
      jebakan: {
        nama: jebakan.getAttribute('name'),
        tabIndex: jebakan.tabIndex,
        tabindexAttr: jebakan.getAttribute('tabindex'),
        ariaHidden: jebakanKotak?.getAttribute('aria-hidden'),
        hidden: jebakanKotak?.hasAttribute('hidden'),
        terlihat: jebakan.getBoundingClientRect().width > 0 && getComputedStyle(jebakanKotak).display !== 'none',
      },
      status: {
        role: document.getElementById('masukan-status')?.getAttribute('role'),
        live: document.getElementById('masukan-status')?.getAttribute('aria-live'),
        hidden: document.getElementById('masukan-status')?.hasAttribute('hidden'),
      },
      tanpaPopup: document.querySelectorAll('dialog[open], .modal[open]').length,
    };
  });
  assert.equal(isian.nama.maks, '40', 'nama maks 40 karakter');
  assert.equal(isian.isi.maks, '1000', 'masukan maks 1000 karakter');
  assert.equal(isian.isi.wajib, true, 'masukan wajib');
  assert.equal(isian.keterangan, KETERANGAN);
  assert.equal(isian.jebakan.nama, 'jebakan');
  assert.equal(isian.jebakan.tabIndex, -1);
  assert.equal(isian.jebakan.tabindexAttr, '-1');
  assert.equal(isian.jebakan.ariaHidden, 'true', 'tersembunyi dari pembaca layar');
  assert.equal(isian.jebakan.hidden, true);
  assert.equal(isian.jebakan.terlihat, false, 'tidak terlihat pengguna');
  assert.equal(isian.status.role, 'status');
  assert.equal(isian.status.live, 'polite');
  assert.equal(isian.status.hidden, true, 'status tersembunyi sebelum mengirim');

  // Kolom jebakan tidak ikut urutan Tab: Tab dari tombol Kirim tidak pernah ke sana.
  await page.focus('#masukan-isi');
  const kunjungan = await page.evaluate(() => {
    const urut = [...document.querySelectorAll('#kartu-masukan input, #kartu-masukan textarea, #kartu-masukan button')]
      .filter((el) => !el.disabled && el.tabIndex >= 0)
      .map((el) => el.id);
    return urut;
  });
  assert.equal(kunjungan.includes('masukan-jebakan'), false, 'jebakan tidak bisa dijangkau Tab');
  assert.deepEqual(kunjungan, ['masukan-nama', 'masukan-isi', 'btn-kirim-masukan']);
  assert.equal(isian.tanpaPopup, 0, 'tanpa pop-up');
});

test('MP-23: saat mengirim tombol nonaktif dan tertulis "Mengirim…", isi JSON sesuai spek', async (t) => {
  const { page } = await buka(t);
  await page.evaluate(() => { window.__perilaku = 'ok'; window.__tunda = 400; });
  await page.fill('#masukan-nama', 'Ayah');
  await page.fill('#masukan-isi', 'Mohon tambah surah Al-Mulk');
  await page.click('#btn-kirim-masukan');
  await page.waitForFunction(() => window.__kirim.length === 1);

  const saatMengirim = await page.evaluate(() => ({
    nonaktif: document.getElementById('btn-kirim-masukan').disabled,
    tombol: document.getElementById('btn-kirim-masukan').textContent.trim(),
    status: document.getElementById('masukan-status').textContent.trim(),
    terlihat: !document.getElementById('masukan-status').hidden,
  }));
  assert.equal(saatMengirim.nonaktif, true);
  assert.equal(saatMengirim.tombol, 'Mengirim…');
  assert.equal(saatMengirim.status, 'Mengirim…');
  assert.equal(saatMengirim.terlihat, true);

  await page.waitForFunction(() => document.getElementById('masukan-status').textContent.trim() === 'Terkirim, terima kasih!');
  const kiriman = await page.evaluate(() => window.__kirim[0]);
  assert.equal(kiriman.tipe, 'text/plain;charset=utf-8');
  const isi = JSON.parse(kiriman.isi);
  assert.deepEqual(Object.keys(isi).sort(), ['aplikasi', 'id', 'jebakan', 'masukan', 'nama', 'perangkat', 'versi']);
  assert.equal(isi.aplikasi, 'Murajaah-play');
  assert.equal(isi.nama, 'Ayah');
  assert.equal(isi.masukan, 'Mohon tambah surah Al-Mulk');
  assert.equal(isi.versi, '2.4.0');
  assert.equal(isi.jebakan, '');
  assert.equal(typeof isi.id, 'string');
  assert.ok(isi.id.length >= 16, 'id acak ada');
  assert.equal(typeof isi.perangkat, 'string');
  assert.ok(isi.perangkat.length > 0 && isi.perangkat.length < 40, 'perangkat ringkas');
  assert.equal(/Mozilla\/5\.0/.test(kiriman.isi), false, 'tanpa user agent utuh');

  const sesudah = await page.evaluate(() => ({
    nonaktif: document.getElementById('btn-kirim-masukan').disabled,
    tombol: document.getElementById('btn-kirim-masukan').textContent.trim(),
    nama: document.getElementById('masukan-nama').value,
    masukan: document.getElementById('masukan-isi').value,
  }));
  assert.equal(sesudah.nonaktif, false, 'tombol aktif lagi');
  assert.equal(sesudah.tombol, 'Kirim');
  assert.equal(sesudah.masukan, '', 'masukan dikosongkan setelah berhasil');
  assert.equal(sesudah.nama, 'Ayah', 'nama panggilan tidak ikut dikosongkan');
});

test('MP-23: berhasil hanya jika ok: true; ok: false menampilkan pesan ditolak dan tulisan tetap utuh', async (t) => {
  const { page } = await buka(t);
  await page.evaluate(() => { window.__perilaku = 'tolak'; });
  await page.fill('#masukan-isi', 'Tulisan yang tidak boleh hilang');
  await page.click('#btn-kirim-masukan');
  await page.waitForFunction(() => !document.getElementById('masukan-status').hidden &&
    document.getElementById('masukan-status').textContent.trim() !== 'Mengirim…');
  assert.equal((await page.textContent('#masukan-status')).trim(), 'Belum bisa terkirim. Coba lagi nanti.');
  assert.equal(await page.inputValue('#masukan-isi'), 'Tulisan yang tidak boleh hilang', 'tulisan tidak hilang saat ditolak');
  assert.equal(await page.getAttribute('#masukan-status', 'role'), 'status');
  assert.equal(await page.getAttribute('#masukan-status', 'aria-live'), 'polite');
  assert.equal(await page.evaluate(() => document.getElementById('masukan-status').classList.contains('is-error')), true);
});

test('MP-23: gagal jaringan (offline dan fetch ditolak) menampilkan pesan gagal dan tulisan tetap utuh', async (t) => {
  const { page, context } = await buka(t);
  // Gagal jaringan biasa.
  await page.evaluate(() => { window.__perilaku = 'gagal'; });
  await page.fill('#masukan-isi', 'Tetap ada setelah gagal jaringan');
  await page.click('#btn-kirim-masukan');
  await page.waitForFunction(() => document.getElementById('masukan-status').textContent.trim() === 'Gagal terkirim. Cek internet, lalu coba lagi.');
  assert.equal((await page.textContent('#masukan-status')).trim(), 'Gagal terkirim. Cek internet, lalu coba lagi.');
  assert.equal(await page.inputValue('#masukan-isi'), 'Tetap ada setelah gagal jaringan');
  assert.equal(await page.evaluate(() => window.__kirim.length), 1);

  // Offline: navigator.onLine false.
  await context.setOffline(true);
  const offline = await page.evaluate(() => navigator.onLine);
  assert.equal(offline, false);
  await page.evaluate(() => { window.__perilaku = 'gagal'; });
  await page.click('#btn-kirim-masukan');
  await page.waitForFunction(() => document.getElementById('masukan-status').textContent.trim() === 'Gagal terkirim. Cek internet, lalu coba lagi.' && window.__kirim.length === 2);
  assert.equal(await page.inputValue('#masukan-isi'), 'Tetap ada setelah gagal jaringan');
  await context.setOffline(false);

  // Jawaban bukan JSON: juga dihitung gagal jaringan.
  await page.evaluate(() => { window.__perilaku = 'bukanjson'; });
  await page.click('#btn-kirim-masukan');
  await page.waitForFunction(() => window.__kirim.length === 3 &&
    document.getElementById('masukan-status').textContent.trim() === 'Gagal terkirim. Cek internet, lalu coba lagi.');
  assert.equal(await page.inputValue('#masukan-isi'), 'Tetap ada setelah gagal jaringan');
});

test('MP-23: tulisan tidak hilang setelah pindah layar (dan setelah muat ulang)', async (t) => {
  const { page, context } = await buka(t);
  await page.evaluate(() => { window.__perilaku = 'gagal'; });
  await page.fill('#masukan-nama', 'Ibu');
  await page.fill('#masukan-isi', 'Tulisan ini harus bertahan di semua layar');
  await page.click('#btn-kirim-masukan');
  await page.waitForFunction(() => document.getElementById('masukan-status').textContent.trim() === 'Gagal terkirim. Cek internet, lalu coba lagi.');

  // Pindah layar: Beranda lalu kembali ke Pengaturan.
  await page.click('button[data-view="rak"]');
  await page.waitForFunction(() => document.body.dataset.view === 'rak');
  await page.click('button[data-view="daftar"]');
  await page.waitForFunction(() => document.body.dataset.view === 'daftar');
  assert.equal(await page.inputValue('#masukan-isi'), 'Tulisan ini harus bertahan di semua layar', 'utuh setelah pindah layar');
  assert.equal(await page.inputValue('#masukan-nama'), 'Ibu', 'nama utuh setelah pindah layar');

  // Tunggu simpanan localStorage lalu muat ulang halaman.
  await page.waitForTimeout(100);
  await page.reload();
  await page.waitForSelector('#workspace:not([hidden])');
  await page.click('button[data-view="daftar"]');
  await page.waitForFunction(() => document.body.dataset.view === 'daftar');
  assert.equal(await page.inputValue('#masukan-isi'), 'Tulisan ini harus bertahan di semua layar', 'utuh setelah muat ulang');
  assert.equal(await page.inputValue('#masukan-nama'), 'Ibu', 'nama utuh setelah muat ulang');

  // Data progres tidak terganggu oleh draf.
  const kunci = await context.pages()[0].evaluate(() => Object.keys(localStorage).sort());
  assert.equal(kunci.includes('hafalan_juz30_masukan_draf_v1'), true);
  assert.equal(kunci.includes('hafalan_juz30_state_v2'), true);
});

test('MP-23: ketukan ganda hanya mengirim sekali', async (t) => {
  const { page } = await buka(t);
  await page.evaluate(() => { window.__perilaku = 'ok'; window.__tunda = 500; });
  await page.fill('#masukan-isi', 'Kirim ganda harus satu kali');
  const tok = await page.evaluate(() => {
    const form = document.getElementById('form-masukan');
    const tombol = document.getElementById('btn-kirim-masukan');
    tombol.click();
    // Ketukan kedua saat tombol sudah nonaktif dan formulir masih mengirim.
    form.dispatchEvent(new Event('submit', { cancelable: true, bubbles: true }));
    tombol.click();
    return window.__kirim.length;
  });
  assert.equal(tok, 1, 'ketukan kedua tidak membuat permintaan baru');
  await page.waitForFunction(() => document.getElementById('masukan-status').textContent.trim() === 'Terkirim, terima kasih!');
  const jumlah = await page.evaluate(() => window.__kirim.length);
  assert.equal(jumlah, 1, 'tepat satu permintaan terkirim');
  assert.equal(await page.inputValue('#masukan-isi'), '', 'masukan dikosongkan sekali saja');
});

test('MP-23: isian tidak sah tidak dikirim dan pesan galat tampil', async (t) => {
  const { page } = await buka(t);
  await page.fill('#masukan-isi', 'du');
  await page.click('#btn-kirim-masukan');
  await page.waitForFunction(() => !document.getElementById('masukan-status').hidden);
  assert.equal((await page.textContent('#masukan-status')).trim(), 'Masukan minimal 3 karakter.');
  assert.equal(await page.evaluate(() => window.__kirim.length), 0, 'tidak ada kiriman');
  assert.equal(await page.inputValue('#masukan-isi'), 'du', 'tulisan tidak hilang');

  // Kolom nama dibatasi 40 karakter oleh peramban; paksa 41 lewat skrip
  // untuk memastikan pemeriksaan masukan.js tetap menolaknya.
  await page.evaluate(() => { document.getElementById('masukan-nama').value = 'N'.repeat(41); });
  await page.fill('#masukan-isi', 'Isi yang sah');
  await page.click('#btn-kirim-masukan');
  await page.waitForFunction(() => document.getElementById('masukan-status').textContent.trim() === 'Nama panggilan maksimal 40 karakter.');
  assert.equal(await page.evaluate(() => window.__kirim.length), 0);
});

test('MP-23: formulir utuh di lebar 360 px, tanpa gulir ke samping', async (t) => {
  const { page } = await buka(t, { viewport: { width: 360, height: 780 } });
  // Isi teks panjang untuk menguji pembungkusan.
  await page.fill('#masukan-nama', 'Nama Panggilan Yang Cukup Panjang Sekali');
  await page.fill('#masukan-isi', 'Masukan panjang '.repeat(20));
  // Munculkan kotak pesan (keadaan gagal) supaya ikut diukur.
  await page.evaluate(() => { window.__perilaku = 'gagal'; });
  await page.click('#btn-kirim-masukan');
  await page.waitForFunction(() => !document.getElementById('masukan-status').hidden);
  const ukur = await page.evaluate(() => {
    const ids = ['kartu-masukan', 'masukan-nama', 'masukan-isi', 'masukan-keterangan', 'btn-kirim-masukan', 'masukan-status'];
    const kotak = ids.map((id) => {
      const el = document.getElementById(id);
      const r = el.getBoundingClientRect();
      return {
        id,
        ada: Boolean(el),
        lebar: r.width,
        tinggi: r.height,
        kiri: r.left,
        kanan: r.right,
        isian: ['INPUT', 'TEXTAREA'].includes(el.tagName),
        utuh: el.scrollWidth <= el.clientWidth + 1,
      };
    });
    return {
      kotak,
      overflow: document.documentElement.scrollWidth - window.innerWidth,
      statusTerlihat: !document.getElementById('masukan-status').hidden,
    };
  });
  assert.equal(ukur.statusTerlihat, true);
  assert.equal(ukur.overflow, 0, 'tidak ada gulir ke samping di 360px');
  for (const k of ukur.kotak) {
    assert.equal(k.ada, true, `${k.id} ada`);
    assert.ok(k.lebar > 0 && k.tinggi > 0, `${k.id} punya ukuran`);
    assert.ok(k.kiri >= 0 && k.kanan <= 360.5, `${k.id} tidak meluber (${k.kiri}..${k.kanan})`);
    // Kolom isian menggulir di dalam dirinya sendiri; yang lain tidak boleh terpotong.
    if (!k.isian) assert.equal(k.utuh, true, `${k.id} tidak terpotong`);
  }
  const tombol = ukur.kotak.find((k) => k.id === 'btn-kirim-masukan');
  assert.ok(tombol.tinggi >= 44, 'target sentuh minimal 44px');

  // Jebakan tetap tidak terlihat dan tidak menambah lebar.
  const jebakan = await page.evaluate(() => {
    const k = document.querySelector('.masukan-jebakan').getBoundingClientRect();
    return { lebar: k.width, tinggi: k.height };
  });
  assert.equal(jebakan.lebar, 0);
  assert.equal(jebakan.tinggi, 0);
});

test('MP-23: changelog memuat poin kirim masukan dan CACHE_NAME naik', async (t) => {
  const { page } = await buka(t);
  await page.evaluate(() => { document.getElementById('changelog').open = true; });
  const isi = await page.$$eval('#changelog .changelog-poin li', (els) => els.map((e) => e.textContent.trim()));
  assert.equal(isi.includes('Kirim masukan langsung dari aplikasi'), true);
  assert.equal(isi.filter((x) => x === 'Kirim masukan langsung dari aplikasi').length, 1);
  const sw = await readFile(join(ROOT, 'sw.js'), 'utf8');
  const nama = /const CACHE_NAME = '([^']+)'/.exec(sw)[1];
  const versi = Number(/^hafalan-juz30-cache-v(\d+)$/.exec(nama)?.[1]);
  assert.ok(versi >= 75, `CACHE_NAME minimal v75 (sekarang ${nama})`);
});
