// Tes MP-23 bagian A: mesin kirim masukan (tanpa tampilan).
// Semua jawaban server tiruan; tidak ada permintaan ke alamat asli.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import {
  ALAMAT_MASUKAN,
  BATAS_MASUKAN,
  BATAS_NAMA,
  BATAS_WAKTU_MS,
  JENIS_ISI,
  NAMA_APLIKASI,
  buatIsiJSON,
  buatPengirim,
  idUntukIsi,
  kirimMasukan,
  periksaIsian,
  ringkasPerangkat,
} from '../data/masukan.js';

const ROOT = fileURLToPath(new URL('../', import.meta.url));
const UA_ANDROID =
  'Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36';
const navigatorTiruan = (onLine = true, userAgent = UA_ANDROID) => ({ onLine, userAgent });

function fetchTiruan(jawaban, catat = []) {
  const fn = async (alamat, opsi) => {
    catat.push({ alamat, opsi });
    if (typeof jawaban === 'function') return jawaban(alamat, opsi);
    return { text: async () => jawaban };
  };
  fn.panggilan = catat;
  return fn;
}

test('jawaban ok true → terkirim, header dan isi JSON sesuai spek', async () => {
  const catat = [];
  const kirim = buatPengirim({
    fetchFn: fetchTiruan('{"ok":true,"pesan":"Tersimpan"}', catat),
    navigatorObj: navigatorTiruan(),
  });
  const hasil = await kirim({ nama: 'Ayah', masukan: 'Mohon tambah surah', versi: '2.4.0' });
  assert.equal(hasil.status, 'terkirim');
  assert.deepEqual(hasil.jawaban, { ok: true, pesan: 'Tersimpan' });
  assert.equal(catat.length, 1);
  assert.equal(catat[0].alamat, ALAMAT_MASUKAN);
  assert.equal(catat[0].opsi.method, 'POST');
  assert.equal(catat[0].opsi.headers['Content-Type'], 'text/plain;charset=utf-8');
  assert.equal(JENIS_ISI, 'text/plain;charset=utf-8');
  const isi = JSON.parse(catat[0].opsi.body);
  assert.deepEqual(Object.keys(isi), [
    'id',
    'aplikasi',
    'nama',
    'masukan',
    'versi',
    'perangkat',
    'jebakan',
  ]);
  assert.equal(isi.aplikasi, NAMA_APLIKASI);
  assert.equal(isi.aplikasi, 'Murajaah-play');
  assert.equal(isi.nama, 'Ayah');
  assert.equal(isi.masukan, 'Mohon tambah surah');
  assert.equal(isi.versi, '2.4.0');
  assert.equal(isi.perangkat, 'Android 14, Chrome');
  assert.equal(isi.jebakan, '');
  assert.ok(typeof isi.id === 'string' && isi.id.length >= 16, 'id berupa string acak');
  assert.ok(!catat[0].opsi.body.includes('Mozilla/5.0'), 'user agent utuh tidak ikut terkirim');
});

test('jawaban ok false → ditolak', async () => {
  const kirim = buatPengirim({
    fetchFn: fetchTiruan('{"ok":false,"pesan":"Jeda"}'),
    navigatorObj: navigatorTiruan(),
  });
  const hasil = await kirim({ masukan: 'Tolong perbaiki audio' });
  assert.equal(hasil.status, 'ditolak');
  assert.equal(hasil.jawaban.ok, false);
});

test('offline → gagal dengan sebab offline', async () => {
  const kirim = buatPengirim({
    fetchFn: async () => {
      throw new TypeError('Failed to fetch');
    },
    navigatorObj: navigatorTiruan(false),
  });
  const hasil = await kirim({ masukan: 'Coba saat offline' });
  assert.deepEqual(hasil, { status: 'gagal', sebab: 'offline' });
});

test('gagal jaringan tanpa keterangan offline → sebab jaringan', async () => {
  const kirim = buatPengirim({
    fetchFn: async () => {
      throw new TypeError('Failed to fetch');
    },
    navigatorObj: navigatorTiruan(true),
  });
  const hasil = await kirim({ masukan: 'Jaringan putus' });
  assert.deepEqual(hasil, { status: 'gagal', sebab: 'jaringan' });
});

test('jawaban bukan JSON → gagal dengan sebab bukan json', async () => {
  for (const teks of ['<html>Login</html>', '', 'ok', '{"ok":']) {
    const kirim = buatPengirim({
      fetchFn: fetchTiruan(teks),
      navigatorObj: navigatorTiruan(),
    });
    const hasil = await kirim({ masukan: 'Jawaban rusak' });
    assert.deepEqual(hasil, { status: 'gagal', sebab: 'bukan json' }, `teks: ${teks}`);
  }
});

test('batas waktu bawaan 20 detik dan permintaan diputus saat lewat', async () => {
  assert.equal(BATAS_WAKTU_MS, 20_000);
  let diputus = false;
  const kirim = buatPengirim({
    batasWaktuMs: 30,
    fetchFn: (alamat, opsi) =>
      new Promise((_, tolak) => {
        opsi.signal.addEventListener('abort', () => {
          diputus = true;
          tolak(Object.assign(new Error('aborted'), { name: 'AbortError' }));
        });
      }),
    navigatorObj: navigatorTiruan(),
  });
  const hasil = await kirim({ masukan: 'Server menggantung' });
  assert.deepEqual(hasil, { status: 'gagal', sebab: 'batas waktu' });
  assert.ok(diputus, 'AbortController dijalankan');
});

test('lewat 20 detik nyata → gagal batas waktu, bukan menggantung', async () => {
  const kirim = buatPengirim({
    fetchFn: () => new Promise(() => {}),
    navigatorObj: navigatorTiruan(),
  });
  const mulai = Date.now();
  const hasil = await kirim({ masukan: 'Lewat batas' });
  const lama = Date.now() - mulai;
  assert.deepEqual(hasil, { status: 'gagal', sebab: 'batas waktu' });
  assert.ok(lama >= 19_500 && lama <= 25_000, `lama ${lama} ms`);
});

test('kirim ulang isi yang sama memakai id yang sama; isi lain id lain', () => {
  const a = JSON.parse(buatIsiJSON({ nama: 'Ayah', masukan: 'Isi sama', versi: '2.4.0', perangkat: 'X' }));
  const b = JSON.parse(buatIsiJSON({ nama: 'Ayah', masukan: 'Isi sama', versi: '2.4.0', perangkat: 'X' }));
  const c = JSON.parse(buatIsiJSON({ nama: 'Ayah', masukan: 'Isi beda', versi: '2.4.0', perangkat: 'X' }));
  const d = JSON.parse(buatIsiJSON({ nama: 'Ibu', masukan: 'Isi sama', versi: '2.4.0', perangkat: 'X' }));
  assert.equal(a.id, b.id, 'isi sama → id sama');
  assert.notEqual(a.id, c.id, 'masukan beda → id beda');
  assert.notEqual(a.id, d.id, 'nama beda → id beda');
  assert.equal(a.id, idUntukIsi({ nama: 'Ayah', masukan: 'Isi sama', versi: '2.4.0' }));
  assert.equal(a.id, idUntukIsi({ nama: 'Ayah', masukan: 'Isi sama', versi: '2.4.0' }));
});

test('kirim ulang isi yang sama ke server memakai id yang sama', async () => {
  const catat = [];
  const kirim = buatPengirim({
    fetchFn: fetchTiruan('{"ok":true}', catat),
    navigatorObj: navigatorTiruan(),
  });
  await kirim({ nama: 'Ayah', masukan: 'Kirim dua kali', versi: '2.4.0' });
  await kirim({ nama: 'Ayah', masukan: 'Kirim dua kali', versi: '2.4.0' });
  assert.equal(catat.length, 2);
  assert.equal(JSON.parse(catat[0].opsi.body).id, JSON.parse(catat[1].opsi.body).id);
});

test('panggilan ganda saat masih mengirim hanya mengirim sekali', async () => {
  let lepas;
  const catat = [];
  const fetchFn = (alamat, opsi) => {
    catat.push({ alamat, opsi });
    return new Promise((ok) => {
      lepas = () => ok({ text: async () => '{"ok":true}' });
    });
  };
  const kirim = buatPengirim({ fetchFn, navigatorObj: navigatorTiruan() });
  const p1 = kirim({ masukan: 'Ketuk dua kali' });
  const p2 = kirim({ masukan: 'Ketuk dua kali' });
  assert.equal(p1, p2, 'panggilan kedua memakai janji yang sama');
  assert.equal(catat.length, 1, 'hanya satu permintaan');
  assert.equal(kirim.sedangMengirim(), true);
  lepas();
  const [h1, h2] = await Promise.all([p1, p2]);
  assert.equal(h1.status, 'terkirim');
  assert.equal(h2.status, 'terkirim');
  assert.equal(catat.length, 1);
  assert.equal(kirim.sedangMengirim(), false);

  // Setelah selesai, pengiriman baru boleh jalan lagi
  const p3 = kirim({ masukan: 'Ketuk dua kali' });
  lepas();
  await p3;
  assert.equal(catat.length, 2);
});

test('pemeriksaan isian: nama boleh kosong maks 40, masukan 3–1000', () => {
  assert.equal(periksaIsian({ nama: '', masukan: 'abc' }).sah, true);
  assert.equal(periksaIsian({ nama: 'x'.repeat(BATAS_NAMA), masukan: 'abc' }).sah, true);
  assert.equal(periksaIsian({ nama: 'x'.repeat(BATAS_NAMA + 1), masukan: 'abc' }).galat.nama.length > 0, true);
  assert.equal(periksaIsian({ masukan: 'ab' }).galat.masukan.length > 0, true);
  assert.equal(periksaIsian({ masukan: '   ' }).galat.masukan.length > 0, true);
  assert.equal(periksaIsian({ masukan: 'abc' }).sah, true);
  assert.equal(periksaIsian({ masukan: 'x'.repeat(BATAS_MASUKAN) }).sah, true);
  assert.equal(periksaIsian({ masukan: 'x'.repeat(BATAS_MASUKAN + 1) }).galat.masukan.length > 0, true);
  assert.equal(periksaIsian({ nama: '  Ayah  ', masukan: '  halo  ' }).nilai.nama, 'Ayah');
  assert.equal(periksaIsian({ nama: '  Ayah  ', masukan: '  halo  ' }).nilai.masukan, 'halo');
});

test('isian tidak sah tidak dikirim ke jaringan', async () => {
  const catat = [];
  const kirim = buatPengirim({
    fetchFn: fetchTiruan('{"ok":true}', catat),
    navigatorObj: navigatorTiruan(),
  });
  const hasil = await kirim({ nama: 'x'.repeat(41), masukan: 'abc' });
  assert.equal(hasil.status, 'gagal');
  assert.equal(hasil.sebab, 'isian tidak sah');
  assert.ok(hasil.galat.nama);
  const hasil2 = await kirim({ masukan: 'ab' });
  assert.equal(hasil2.sebab, 'isian tidak sah');
  assert.ok(hasil2.galat.masukan);
  assert.equal(catat.length, 0);
});

test('ringkasan perangkat ringkas dan tidak membawa user agent utuh', () => {
  assert.equal(ringkasPerangkat(UA_ANDROID), 'Android 14, Chrome');
  assert.equal(
    ringkasPerangkat(
      'Mozilla/5.0 (iPhone; CPU iPhone OS 17_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.2 Mobile/15E148 Safari/604.1'
    ),
    'iOS 17, Safari'
  );
  assert.equal(
    ringkasPerangkat(
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36 Edg/120.0.0.0'
    ),
    'Windows, Edge'
  );
  assert.equal(ringkasPerangkat(''), 'Tidak diketahui');
});

test('CSP: hanya dua alamat kirim yang ditambahkan ke connect-src', async () => {
  const html = await readFile(path.join(ROOT, 'index.html'), 'utf8');
  const m = /http-equiv="Content-Security-Policy"\s*content="([^"]+)"/.exec(html);
  assert.ok(m, 'meta CSP ada');
  const csp = m[1];
  assert.equal(
    csp,
    "default-src 'self'; script-src 'self' https://gc.zgo.at; style-src 'self'; font-src 'self'; img-src 'self' data: https://murajaahplay.goatcounter.com https://goatcounter.com https://*.goatcounter.com; connect-src 'self' https://everyayah.com https://murajaahplay.goatcounter.com https://goatcounter.com https://*.goatcounter.com https://script.google.com https://script.googleusercontent.com; media-src 'self' https://everyayah.com; manifest-src 'self'; worker-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'"
  );
  const connect = /connect-src ([^;]+)/.exec(csp)[1].split(/\s+/);
  assert.ok(connect.includes('https://script.google.com'));
  assert.ok(connect.includes('https://script.googleusercontent.com'));
  assert.equal(connect.length, 7, 'tidak ada alamat lain yang ikut masuk');
});

async function muatSw({ fetchTiruan: fetchSw } = {}) {
  const sw = await readFile(path.join(ROOT, 'sw.js'), 'utf8');
  const listener = {};
  const isiCache = new Map();
  const tersimpan = new Set(['hafalan-juz30-cache-v71']);
  class FakeRequest {
    constructor(input, init = {}) {
      const u = new URL(input, 'http://localhost/');
      this.url = u.href;
      this.method = init.method || 'GET';
      this.mode = init.mode || 'cors';
      this.headers = new Headers(init.headers || {});
    }
  }
  const konteks = {
    self: {
      addEventListener: (nama, fn) => {
        listener[nama] = fn;
      },
      skipWaiting: () => {},
      clients: { claim: () => Promise.resolve() },
      location: { origin: 'http://localhost' },
    },
    caches: {
      keys: async () => [...tersimpan],
      delete: async (k) => tersimpan.delete(k),
      open: async (nama) => {
        if (!isiCache.has(nama)) isiCache.set(nama, new Map());
        const peta = isiCache.get(nama);
        return {
          match: async (req) => peta.get(typeof req === 'string' ? req : req.url),
          put: async (req, res) => peta.set(typeof req === 'string' ? req : req.url, res),
        };
      },
    },
    fetch:
      fetchSw ||
      (async (req) => {
        const isi = String(typeof req === 'string' ? req : req.url);
        const jenis = isi.endsWith('.css')
          ? 'text/css'
          : isi.endsWith('.json')
            ? 'application/json'
            : 'application/octet-stream';
        const res = {
          ok: true,
          type: 'basic',
          status: 200,
          headers: { get: (k) => (k.toLowerCase() === 'content-type' ? jenis : null) },
        };
        res.clone = () => ({ ...res, clone: res.clone });
        return res;
      }),
    URL,
    Request: FakeRequest,
    Response,
    Headers,
    console,
  };
  vm.createContext(konteks);
  vm.runInContext(sw, konteks);
  return {
    listener,
    sw,
    isiCache,
    namaShell: sw.match(/const CACHE_NAME = '([^']+)'/)[1],
  };
}

test('service worker: masukan.js masuk precache dan CACHE_NAME naik', async () => {
  const { listener, sw, isiCache, namaShell } = await muatSw();
  const versi = Number(namaShell.match(/-v(\d+)$/)[1]);
  assert.ok(versi >= 72, `versi cache ${namaShell}`);
  let tugas;
  listener.install({ waitUntil: (p) => (tugas = p) });
  await tugas;
  const shell = isiCache.get(namaShell);
  assert.ok(shell.has('./data/masukan.js'), 'masukan.js tersimpan untuk offline');
  assert.ok(shell.has('./app.js') && shell.has('./index.html'));
  assert.ok(sw.includes("'./data/masukan.js'"), 'masukan.js ada di PRECACHE_ASSETS');
});

test('service worker: permintaan ke alamat kirim tidak disentuh', async () => {
  const { listener } = await muatSw();
  for (const alamat of [
    'https://script.google.com/macros/s/AKfycbz-test/exec',
    'https://script.googleusercontent.com/macros/echo?user_content_key=x',
  ]) {
    for (const method of ['GET', 'POST']) {
      let disentuh = false;
      listener.fetch({
        request: new Request(alamat, { method }),
        respondWith: () => {
          disentuh = true;
        },
      });
      assert.equal(disentuh, false, `${method} ${alamat} tidak boleh dijawab service worker`);
    }
  }
});

test('service worker: aset aplikasi sendiri tetap dilayani seperti biasa', async () => {
  const { listener } = await muatSw({
    fetchTiruan: async () => {
      const res = {
        ok: true,
        type: 'basic',
        status: 200,
        headers: { get: () => 'application/javascript' },
      };
      res.clone = () => ({ ...res, clone: res.clone });
      return res;
    },
  });
  let dijawab;
  listener.fetch({
    request: new Request('http://localhost/app.js'),
    respondWith: (p) => {
      dijawab = p;
    },
  });
  assert.ok(dijawab, 'respondWith dipanggil untuk aset sendiri');
  const res = await dijawab;
  assert.equal(res.status, 200);
});

test('pengirim bawaan memakai alamat dan batas waktu spek', async () => {
  assert.equal(typeof kirimMasukan, 'function');
  assert.match(ALAMAT_MASUKAN, /^https:\/\/script\.google\.com\/macros\/s\/.+\/exec$/);
  assert.equal(kirimMasukan.sedangMengirim(), false);
});
