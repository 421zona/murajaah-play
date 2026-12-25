import test from 'node:test';
import assert from 'node:assert/strict';
import { loadJuz30, validateJuz30, validateShell, TOTAL_SURAH, TOTAL_AYAT } from '../scripts/verify-data.mjs';
import { TAJWEED_RULES, clippedRuns, dominantClass, indexChunkOffsets } from '../tajwid.js';

const juz = await loadJuz30();

test('Juz 30 lengkap: 37 surah, nomor 78-114, tanpa duplikat', () => {
  assert.equal(juz.surah.length, TOTAL_SURAH);
  const nomor = juz.surah.map((s) => s.nomor).sort((a, b) => a - b);
  assert.equal(new Set(nomor).size, TOTAL_SURAH);
  assert.equal(nomor[0], 78);
  assert.equal(nomor.at(-1), 114);
});

test('total 564 ayat dan setiap surah punya jumlahAyat yang cocok', () => {
  const total = juz.surah.reduce((n, s) => n + s.ayat.length, 0);
  assert.equal(total, TOTAL_AYAT);
  for (const s of juz.surah) {
    assert.equal(s.ayat.length, s.jumlahAyat, `surah ${s.nama}`);
  }
});

test('setiap ayat punya teks Arab, terjemahan, dan potongan lengkap', () => {
  for (const s of juz.surah) {
    s.ayat.forEach((a, i) => {
      assert.equal(a.nomor, i + 1, `surah ${s.nama} urutan ayat`);
      assert.ok(a.arab && a.arab.trim(), `surah ${s.nama} ayat ${a.nomor} arab kosong`);
      assert.ok(a.terjemahan && a.terjemahan.trim(), `surah ${s.nama} ayat ${a.nomor} terjemahan kosong`);
      assert.ok(Array.isArray(a.potongan) && a.potongan.length > 0, `surah ${s.nama} ayat ${a.nomor} potongan kosong`);
      for (const p of a.potongan) {
        assert.ok(p.arab && p.arti, `surah ${s.nama} ayat ${a.nomor} potongan tidak lengkap`);
      }
      const joined = a.potongan.map((p) => p.arab).join(' ').replace(/\s+/g, ' ').trim();
      assert.equal(joined, a.arab.replace(/\s+/g, ' ').trim(), `surah ${s.nama} ayat ${a.nomor} potongan tidak utuh`);
    });
  }
});

test('setiap file data mencantumkan sumber teks, terjemahan, tajwid, URL, dan lisensi', () => {
  for (const { rel, data } of juz.files) {
    assert.ok(data.sumberTeks, `${rel} tanpa sumberTeks`);
    assert.ok(data.sumberTerjemahan, `${rel} tanpa sumberTerjemahan`);
    assert.ok(data.sumberUrl, `${rel} tanpa sumberUrl`);
    assert.ok(data.lisensi, `${rel} tanpa lisensi`);
    assert.ok(data.sumberTajwid, `${rel} tanpa sumberTajwid`);
    assert.ok(data.lisensiTajwid, `${rel} tanpa lisensiTajwid`);
    assert.ok(data.sumberTeks.includes('Mushaf Standar Indonesia'), `${rel} sumberTeks bukan MSI`);
    assert.ok(data.sumberTerjemahan.includes('Kemenag'), `${rel} sumberTerjemahan bukan Kemenag`);
    assert.ok(data.lisensiTajwid.includes('MIT'), `${rel} anotasi tajwid bukan MIT`);
  }
});

test('anotasi tajwid semua ayat sah dan tidak bertumpang', () => {
  let spans = 0;
  const known = new Set(TAJWEED_RULES.map((rule) => rule.class));
  for (const s of juz.surah) {
    for (const a of s.ayat) {
      assert.ok(Array.isArray(a.tajwid), `${s.nama} ${a.nomor}: tajwid tidak ada`);
      let prevEnd = 0;
      for (const t of a.tajwid) {
        assert.ok(known.has(t.class), `kelas ${t.class} tidak dikenal`);
        assert.ok(t.start >= 0 && t.start < t.end && t.end <= a.arab.length, `${s.nama} ${a.nomor}: offset salah`);
        assert.ok(t.start >= prevEnd, `${s.nama} ${a.nomor}: anotasi bertumpang`);
        prevEnd = t.end;
        spans += 1;
      }
    }
  }
  assert.ok(spans > 800, `hanya ${spans} anotasi`);
});

test('anotasi tajwid menutup huruf utuh, bukan hanya harakat', () => {
  let spans = 0;
  for (const s of juz.surah) {
    for (const a of s.ayat) {
      for (const t of a.tajwid) {
        const slice = a.arab.slice(t.start, t.end);
        assert.match(slice, /[\u0621-\u064A]/, `${s.nama} ${a.nomor}: anotasi tanpa huruf`);
        assert.doesNotMatch(slice, /^[\u064B-\u065F\u0670]/, `${s.nama} ${a.nomor}: anotasi dimulai harakat`);
        spans += 1;
      }
    }
  }
  assert.ok(spans > 1000, `hanya ${spans} anotasi`);
});

test('clippedRuns memotong ke rentang teks dan mengabaikan kelas asing', () => {
  const text = 'عَمَّ';
  const runs = clippedRuns(text, 10, [
    { class: 'ghunnah', start: 9, end: 12 },
    { class: 'tidak-dikenal', start: 10, end: 11 },
  ]);
  assert.deepEqual(runs, [{ className: 'ghunnah', from: 0, to: 2 }]);
  assert.deepEqual(clippedRuns(text, 10, []), []);
  assert.deepEqual(clippedRuns(text, 10, [{ class: 'madd-jaiz', start: 15, end: 17 }]), []);
});

test('clippedRuns mewarnai ligatur lam-alif utuh tanpa menyeret huruf sebelumnya', () => {
  const LAM = '\u0644', ALIF = '\u0627', ALIF_MADDA = '\u0622', WAW = '\u0648', BA = '\u0628';
  const FATHA = '\u064E', SYADDAH = '\u0651', MADDA = '\u0653';
  const LAA = LAM + FATHA + ALIF + MADDA;
  const run = (text, start, end = text.length, offset = 0) => {
    const [r, ...sisa] = clippedRuns(text, offset, [{ class: 'madd-jaiz', start: start + offset, end: end + offset }]);
    assert.equal(sisa.length, 0);
    return [r.from, r.to];
  };
  // Lam ikut, huruf sebelum lam (waw/spasi) tidak.
  assert.deepEqual(run(LAA, 2), [0, 4]);
  assert.deepEqual(run(WAW + FATHA + LAA, 4), [2, 6]);
  assert.deepEqual(run(`${WAW}${FATHA} ${LAA}`, 5), [3, 7]);
  // Harakat ganda di antaranya, tanpa harakat, alif madda, dan potongan di tengah ayat.
  assert.deepEqual(run(WAW + LAM + SYADDAH + FATHA + ALIF + MADDA, 4), [1, 6]);
  assert.deepEqual(run(LAM + ALIF, 1), [0, 2]);
  assert.deepEqual(run(LAM + FATHA + ALIF_MADDA, 2), [0, 3]);
  assert.deepEqual(run(WAW + FATHA + LAA, 4, 6, 10), [2, 6]);
  // Tidak meluas: alif tanpa lam, lam terpisah spasi atau huruf, dan rentang yang tidak mulai di alif.
  assert.deepEqual(run(ALIF + MADDA, 0), [0, 2]);
  assert.deepEqual(run(BA + FATHA + ALIF + MADDA, 2), [2, 4]);
  assert.deepEqual(run(`${LAM}${FATHA} ${ALIF}${MADDA}`, 3), [3, 5]);
  assert.deepEqual(run(LAM + FATHA + BA + FATHA + ALIF, 4), [4, 5]);
  assert.deepEqual(run(LAM + FATHA + WAW, 2), [2, 3]);
});

test('perluasan lam-alif di semua ayat hanya melengkapi ligatur dan tidak bertumpang', () => {
  let meluas = 0;
  const maju = [];
  for (const s of juz.surah) {
    for (const a of s.ayat) {
      let akhir = 0;
      clippedRuns(a.arab, 0, a.tajwid).forEach((r, i) => {
        const info = `${s.nama} ${a.nomor}`;
        assert.ok(r.from >= akhir, `${info}: rentang bertumpang`);
        akhir = r.to;
        assert.ok(r.to <= a.arab.length, `${info}: rentang di luar teks`);
        if (r.to !== a.tajwid[i].end) {
          assert.match(a.arab.slice(r.from, a.tajwid[i].end), /\u0644\p{M}*$/u, info);
          assert.match(a.arab.slice(a.tajwid[i].end, r.to), /^[\u0627\u0622]\p{M}*$/u, info);
          maju.push(`${s.id}:${a.nomor}`);
        }
        if (r.from === a.tajwid[i].start) return;
        assert.match(a.arab.slice(r.from, a.tajwid[i].start), /^\u0644\p{M}*$/u, info);
        meluas++;
      });
    }
  }
  assert.ok(meluas > 0);
  assert.deepEqual(maju, [
    'an-naba:38', 'al-fajr:19', 'al-fajr:25', 'al-balad:6', 'ad-duha:7', 'ad-duha:8', 'al-humazah:2',
  ]);
});

test('clippedRuns menyertakan alif bila rentang berakhir di lam ligatur lam-alif', () => {
  const LAM = '\u0644', ALIF = '\u0627', ALIF_MADDA = '\u0622', WAW = '\u0648', BA = '\u0628';
  const FATHA = '\u064E', FATHATAIN = '\u064B', SYADDAH = '\u0651', MADDA = '\u0653';
  const run = (text, start, end, offset = 0) => {
    const [r, ...sisa] = clippedRuns(text, offset, [{ class: 'ikhfa', start: start + offset, end: end + offset }]);
    assert.equal(sisa.length, 0);
    return [r.from, r.to];
  };
  // Alif dan harakatnya ikut; spasi dan huruf sesudahnya tidak.
  assert.deepEqual(run(`${LAM}${FATHATAIN}${ALIF} ${WAW}`, 0, 2), [0, 3]);
  assert.deepEqual(run(LAM + SYADDAH + FATHATAIN + ALIF, 0, 3), [0, 4]);
  assert.deepEqual(run(LAM + FATHA + ALIF + MADDA + BA, 0, 2), [0, 4]);
  assert.deepEqual(run(LAM + ALIF_MADDA + BA, 0, 1), [0, 2]);
  assert.deepEqual(run(WAW + FATHA + LAM + FATHATAIN + ALIF, 2, 4, 10), [2, 5]);
  // Tidak melebar: lam tanpa alif, alif terpisah spasi/huruf, bukan lam, dan potongan yang habis di lam.
  assert.deepEqual(run(LAM + FATHA + BA, 0, 2), [0, 2]);
  assert.deepEqual(run(`${LAM}${FATHATAIN} ${ALIF}`, 0, 2), [0, 2]);
  assert.deepEqual(run(LAM + FATHA + WAW + ALIF, 0, 2), [0, 2]);
  assert.deepEqual(run(BA + FATHATAIN + ALIF, 0, 2), [0, 2]);
  assert.deepEqual(run(LAM + FATHATAIN, 0, 9), [0, 2]);
});

test('lam-alif di Ad-Duha 7-8 dan Al-Humazah 2 diwarnai utuh, juga per potongan', () => {
  const kasus = [
    ['ad-duha', 7, 'ikhfa', '\u0644\u0651\u064B\u0627'],
    ['ad-duha', 8, 'ikhfa', '\u0644\u064B\u0627'],
    ['al-humazah', 2, 'idgham-bighunnah', '\u0644\u064B\u0627'],
  ];
  for (const [id, nomor, className, ligatur] of kasus) {
    const a = juz.surah.find((s) => s.id === id).ayat.find((x) => x.nomor === nomor);
    const salinan = { arab: a.arab, potongan: a.potongan.map((p) => ({ arab: p.arab })) };
    indexChunkOffsets(salinan);
    const bagian = [[a.arab, 0], ...salinan.potongan.map((p) => [a.arab.slice(p.start, p.end), p.start])];
    let utuh = 0;
    for (const [teks, start] of bagian) {
      let akhir = 0;
      for (const r of clippedRuns(teks, start, a.tajwid)) {
        assert.ok(r.from >= akhir && r.to > r.from && r.to <= teks.length, `${id} ${nomor}`);
        akhir = r.to;
        if (r.className === className && teks.slice(r.from, r.to) === ligatur) utuh++;
      }
    }
    assert.equal(utuh, 2, `${id} ${nomor}: sekali di ayat penuh, sekali di potongannya`);
  }
});

test('dominantClass memilih cakupan terpanjang', () => {
  const text = 'عَمَّ يَتَسَاۤءَلُوْنَ';
  const classList = [
    { class: 'madd-jaiz', start: 0, end: 3 },
    { class: 'ghunnah', start: 0, end: 5 },
  ];
  assert.equal(dominantClass(text, 0, classList), 'ghunnah');
  assert.equal(dominantClass(text, 0, []), null);
});

test('indexChunkOffsets menandai posisi potongan relatif terhadap ayat', () => {
  const ayah = {
    arab: 'عَمَّ يَتَسَاۤءَلُوْنَ',
    potongan: [{ arab: 'عَمَّ' }, { arab: 'يَتَسَاۤءَلُوْنَ' }],
  };
  indexChunkOffsets(ayah);
  assert.equal(ayah.potongan[0].start, 0);
  assert.equal(ayah.potongan[0].end, 5);
  assert.equal(ayah.arab.slice(ayah.potongan[1].start, ayah.potongan[1].end), 'يَتَسَاۤءَلُوْنَ');
});

test('aset yang dirujuk index.html dan precache sw.js tersedia', async () => {
  const errors = await validateShell();
  assert.deepEqual(errors, []);
});

test('audio tidak ikut precache dan memakai cache audio terpisah', async () => {
  const { readFile } = await import('node:fs/promises');
  const path = await import('node:path');
  const { ROOT } = await import('../scripts/verify-data.mjs');
  const sw = await readFile(path.join(ROOT, 'sw.js'), 'utf8');
  assert.ok(sw.includes("const AUDIO_CACHE = 'hafalan-juz30-audio-v1'"), 'cache audio terpisah');
  assert.ok(sw.includes('allowedCaches = new Set([CACHE_NAME, AUDIO_CACHE, FULL_CACHE])'), 'audio & berkas surah tidak ikut terhapus');
  assert.ok(!sw.includes("'./audio/qari/"), 'audio tidak boleh masuk PRECACHE_ASSETS');
  assert.ok(sw.includes('layaniAudio'), 'audio harus dilayani service worker');
});

test('kenaikan versi CACHE_NAME: cache audio & berkas surah data/full tetap selamat', async () => {
  const { readFile } = await import('node:fs/promises');
  const path = await import('node:path');
  const vm = await import('node:vm');
  const { ROOT } = await import('../scripts/verify-data.mjs');
  const sw = await readFile(path.join(ROOT, 'sw.js'), 'utf8');
  assert.ok(sw.includes("const FULL_CACHE = 'hafalan-juz30-surah-v1'"), 'cache surah terpisah');
  assert.ok(sw.includes('allowedCaches = new Set([CACHE_NAME, AUDIO_CACHE, FULL_CACHE])'), 'cache surah tidak ikut terhapus');
  assert.ok(!sw.includes("'./data/full/"), 'data/full tidak boleh masuk PRECACHE_ASSETS');
  assert.ok(sw.includes('layaniSurahPenuh'), 'data/full dilayani service worker');

  // Jalankan handler activate & fetch asli dari sw.js dengan cache tiruan.
  // Nama cache shell lama diturunkan dari CACHE_NAME, jadi tes tidak perlu diubah tiap versi naik.
  const namaShell = sw.match(/const CACHE_NAME = '([^']+)'/)[1];
  const versiShell = Number(namaShell.match(/-v(\d+)$/)[1]);
  const shellLama = namaShell.replace(/-v\d+$/, `-v${versiShell - 1}`);
  const listener = {};
  const tersimpan = new Set([
    shellLama,
    namaShell,
    'hafalan-juz30-audio-v1',
    'hafalan-juz30-surah-v1',
  ]);
  const dibuka = [];
  const konteks = {
    self: {
      addEventListener: (nama, fn) => { listener[nama] = fn; },
      skipWaiting: () => {},
      clients: { claim: () => Promise.resolve() },
      location: { origin: 'http://localhost' },
    },
    caches: {
      keys: async () => [...tersimpan],
      delete: async (k) => tersimpan.delete(k),
      open: async (nama) => {
        dibuka.push(nama);
        return { match: async () => undefined, put: async () => undefined };
      },
    },
    fetch: async () => { throw new Error('luring'); },
    URL, Request, Response, console,
  };
  vm.createContext(konteks);
  vm.runInContext(sw, konteks);

  let tugas;
  listener.activate({ waitUntil: (p) => { tugas = p; } });
  await tugas;
  assert.ok(tersimpan.has(namaShell), 'cache aplikasi versi baru');
  assert.ok(!tersimpan.has(shellLama), 'cache aplikasi lama dihapus');
  assert.ok(tersimpan.has('hafalan-juz30-audio-v1'), 'audio selamat');
  assert.ok(tersimpan.has('hafalan-juz30-surah-v1'), 'berkas surah data/full/ selamat');

  dibuka.length = 0;
  let jawaban;
  listener.fetch({
    request: new Request('http://localhost/data/full/surah-001.json'),
    respondWith: (p) => { jawaban = p; },
  });
  const res = await jawaban;
  assert.deepEqual(dibuka, ['hafalan-juz30-surah-v1'], 'data/full memakai cache surah sendiri');
  assert.equal(res.status, 503, 'luring & belum diunduh → 503, bukan crash');
});

test('font Arab lokal (LPMQ + Noto Naskh) tersedia dan dipakai CSS', async () => {
  const { readFile } = await import('node:fs/promises');
  const { existsSync } = await import('node:fs');
  const path = await import('node:path');
  const { ROOT } = await import('../scripts/verify-data.mjs');
  const css = await readFile(path.join(ROOT, 'style.css'), 'utf8');
  assert.ok(css.includes("url('./fonts/lpmq-isep-misbah.ttf')"), 'CSS tidak memuat LPMQ');
  assert.ok(css.includes("url('./fonts/noto-naskh-arabic-regular.ttf')"), 'CSS tidak memuat Noto Naskh');
  assert.ok(css.includes("html[data-arabic-font='jelas']"), 'CSS tanpa aturan gaya jelas');
  for (const file of ['fonts/lpmq-isep-misbah.ttf', 'fonts/noto-naskh-arabic-regular.ttf']) {
    assert.ok(existsSync(path.join(ROOT, file)), `${file} tidak ada`);
  }
});

test('validator menolak data yang rusak', () => {
  const rusak = {
    files: [{ rel: 'x.json', data: { sumberTeks: 'x' } }],
    surah: [{ nomor: 78, nama: 'A', id: 'a', namaArab: 'ا', artiNama: 'x', golongan: 'Makkiyah', jumlahAyat: 1, ayat: [{ nomor: 1, arab: '', terjemahan: '', potongan: [] }] }],
  };
  const errors = validateJuz30(rusak);
  assert.ok(errors.length > 0);
  assert.ok(errors.some((e) => e.includes('jumlah surah')));
  assert.ok(errors.some((e) => e.includes('teks arab kosong')));
});
