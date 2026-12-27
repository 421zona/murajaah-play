import test from 'node:test';
import assert from 'node:assert/strict';
import { STORAGE_KEY, exportProgressToFile, loadProgressState, parseImportedProgress, saveProgressState } from '../storage.js';

test('impor menolak input bukan JSON / terlalu besar', () => {
  assert.throws(() => parseImportedProgress('bukan json'));
  assert.throws(() => parseImportedProgress('x'.repeat(2 * 1024 * 1024 + 1)));
  assert.throws(() => parseImportedProgress('{"foo":1}'));
});

test('impor membersihkan prototype pollution dan nilai tak valid', () => {
  const s = parseImportedProgress(
    '{"skor":-5,"mode":"hack","progres":{"__proto__":{"1":{"status":"hafal"}},"an-naba":{"1":{"status":"x","repeats":-1},"abc":{}}}}'
  );
  assert.equal(s.skor, 0);
  assert.equal(s.mode, 'susun');
  assert.equal({}.status, undefined);
  assert.deepEqual(s.progress['an-naba'], { 1: { status: 'belum', repeats: 0 } });
});

test('preset anak: instalasi baru Dampingi, state lama Mandiri, nilai tak valid aman', () => {
  const simpanan = new Map();
  globalThis.window = {
    localStorage: {
      getItem: (k) => simpanan.get(k) ?? null,
      setItem: (k, v) => simpanan.set(k, v),
    },
  };
  const muat = (state) => {
    simpanan.clear();
    if (state) simpanan.set(STORAGE_KEY, JSON.stringify(state));
    const s = loadProgressState();
    return [s.presetAnak, s.arabicFont, s.arabicSize, s.tajwidColors, s.modeLengkap, s.mode];
  };
  try {
    const dampingi = ['dampingi', 'jelas', 'lg', false, false, 'susun'];
    const lama = ['mandiri', 'mushaf', 'md', true, true, 'baca'];
    assert.deepEqual(muat(null), dampingi);
    assert.deepEqual(muat({ mode: 'baca' }), lama);
    assert.deepEqual(muat({ mode: 'baca', presetAnak: 'hack' }), lama);
    // Pilihan "Sederhana" versi lama tidak boleh membuat Mandiri tanpa Sembunyi/Uji.
    assert.deepEqual(muat({ mode: 'baca', modeLengkap: false }), lama);
    assert.deepEqual(muat({ mode: 'uji' }), ['mandiri', 'mushaf', 'md', true, true, 'uji']);
    // Dampingi tidak boleh terjebak di latihan yang tersembunyi.
    assert.deepEqual(muat({ presetAnak: 'dampingi', mode: 'uji', modeLengkap: true }), dampingi);

    // Preferensi dan progres lama utuh, juga setelah disimpan ulang.
    const progress = { 'an-nas': { 1: { status: 'hafal', repeats: 2 } } };
    muat({ arabicFont: 'jelas', arabicSize: 'sm', progress, levelSelesai: ['an-nas:1'] });
    saveProgressState(loadProgressState());
    const s = loadProgressState();
    assert.deepEqual([s.presetAnak, s.arabicFont, s.arabicSize], ['mandiri', 'jelas', 'sm']);
    assert.deepEqual([s.progress, s.levelSelesai], [progress, ['an-nas:1']]);

    saveProgressState({ ...s, presetAnak: 'dampingi' });
    assert.equal(loadProgressState().presetAnak, 'dampingi');
  } finally {
    delete globalThis.window;
  }
});

test('impor membaca preset anak; cadangan lama menjadi Mandiri', () => {
  const impor = (preferensi) => parseImportedProgress(JSON.stringify({ skor: 1, preferensi })).presetAnak;
  assert.equal(impor({ presetAnak: 'dampingi' }), 'dampingi');
  assert.equal(impor({ presetAnak: 7 }), 'mandiri');
  assert.equal(impor(undefined), 'mandiri');
});

test('daftar surah diunduh tersimpan, tersaring, dan ikut impor', () => {
  const s = parseImportedProgress(
    JSON.stringify({ skor: 1, surahDiunduh: ['al-fatihah', 'al-fatihah', '../jahat', 7] })
  );
  assert.deepEqual(s.surahDiunduh, ['al-fatihah']);
});

test('pengenalan awal: default belum selesai dan hanya nilai boolean yang disimpan', () => {
  const simpanan = new Map();
  globalThis.window = {
    localStorage: {
      getItem: (k) => simpanan.get(k) ?? null,
      setItem: (k, v) => simpanan.set(k, v),
    },
  };
  try {
    assert.equal(loadProgressState().pengenalanSelesai, false);
    const s = loadProgressState();
    s.pengenalanSelesai = true;
    saveProgressState(s);
    assert.equal(loadProgressState().pengenalanSelesai, true);
    simpanan.clear();
    simpanan.set(STORAGE_KEY, JSON.stringify({ pengenalanSelesai: 'ya' }));
    assert.equal(loadProgressState().pengenalanSelesai, false);
  } finally {
    delete globalThis.window;
  }
});

test('salahHariIni: cadangan lama tetap terbaca, nilai baru disaring, simpan-muat bolak-balik', () => {
  const lama = parseImportedProgress('{"progres":{"an-nas":{"1":{"status":"hafal"}}}}');
  assert.deepEqual(lama.salahHariIni, {}, 'cadangan lama tanpa salahHariIni tetap terbaca');

  const kotor = parseImportedProgress(
    JSON.stringify({
      skor: 10,
      salahHariIni: {
        'an-nas:1': { tanggal: '2026-12-25', jumlah: 2 },
        'an-nas:2': { tanggal: '25-12-2026', jumlah: 1 },
        'an-nas:3': { tanggal: '2026-12-25', jumlah: 0 },
        'an-nas:4': { tanggal: '2026-12-25', jumlah: 'banyak' },
        'bukan kunci': { tanggal: '2026-12-25', jumlah: 1 },
        '__proto__': { tanggal: '2026-12-25', jumlah: 1 },
      },
    })
  );
  assert.deepEqual(kotor.salahHariIni, { 'an-nas:1': { tanggal: '2026-12-25', jumlah: 2 } });
  assert.equal({}.tanggal, undefined);

  const simpanan = new Map();
  globalThis.window = {
    localStorage: {
      getItem: (k) => simpanan.get(k) ?? null,
      setItem: (k, v) => simpanan.set(k, v),
    },
  };
  try {
    const s = loadProgressState();
    s.salahHariIni = { 'an-nas:1': { tanggal: '2026-12-25', jumlah: 2 } };
    saveProgressState(s);
    assert.deepEqual(loadProgressState().salahHariIni, {
      'an-nas:1': { tanggal: '2026-12-25', jumlah: 2 },
    });
    simpanan.clear();
    simpanan.set(STORAGE_KEY, JSON.stringify({ levelSelesai: ['an-nas:1'] }));
    assert.deepEqual(loadProgressState().salahHariIni, {}, 'state lama tanpa field tetap aman');
  } finally {
    delete globalThis.window;
  }
});

test('state v75 lengkap: muat, simpan ulang, semua field lama sama persis', () => {
  const v75 = {
    activeSurahId: 'al-fatihah',
    activeAyahIndex: 2,
    ayatTerakhir: { surahId: 'al-fatihah', nomor: 3, index: 2 },
    mode: 'baca',
    showTranslation: false,
    presetAnak: 'mandiri',
    arabicSize: 'lg',
    arabicFont: 'jelas',
    modeLengkap: true,
    tajwidColors: true,
    theme: 'dark',
    latar: 'langit',
    latarTerbuka: ['kertas', 'langit'],
    soundMuted: true,
    audioUlang: 3,
    surahSort: 'mushaf',
    skor: 42,
    levelSelesai: ['an-nas:1', 'an-nas:2'],
    salahHariIni: { 'an-nas:1': { tanggal: '2026-12-25', jumlah: 2 } },
    susunTertunda: { 'an-nas:2': { placedCount: 1, lives: 2, kesalahan: 1, wrongArab: 'قُلْ' } },
    progress: {
      'an-nas': {
        1: { status: 'hafal', repeats: 2, tingkat: 3, terakhir: '2026-12-20' },
        2: { status: 'ulang', repeats: 0, tingkat: 0, terakhir: '2026-12-24' },
      },
      'al-fatihah': { 1: { status: 'hafal', repeats: 1, tingkat: 1, terakhir: '2026-12-26' } },
    },
    surahDiunduh: ['al-fatihah'],
    terakhirEkspor: '2026-12-01T00:00:00.000Z',
    pengingatCadanganDitutup: '2026-12-02T00:00:00.000Z',
    pengenalanSelesai: true,
  };
  const simpanan = new Map();
  globalThis.window = {
    localStorage: {
      getItem: (k) => simpanan.get(k) ?? null,
      setItem: (k, v) => simpanan.set(k, v),
    },
  };
  try {
    simpanan.set(STORAGE_KEY, JSON.stringify(v75));
    const awal = loadProgressState();
    saveProgressState(awal);
    const ulang = loadProgressState();
    const { hariLatihan: _a, ...lamaAwal } = awal;
    const { hariLatihan: _u, ...lamaUlang } = ulang;
    assert.deepEqual(lamaUlang, lamaAwal, 'semua field lama sama persis setelah simpan ulang');
    assert.deepEqual(ulang.progress, awal.progress);
    assert.deepEqual(ulang.skor, 42);
    assert.equal(awal.mode, 'baca');
    assert.equal(awal.activeSurahId, 'al-fatihah');
    assert.deepEqual(ulang.hariLatihan, ['2026-12-20', '2026-12-24', '2026-12-26']);
  } finally {
    delete globalThis.window;
  }
});

test('hariLatihan: cadangan lama aman, nilai rusak dibuang, ekspor-impor mempertahankan', async () => {
  const lama = parseImportedProgress(
    JSON.stringify({ skor: 1, progress: { 'an-nas': { 1: { status: 'hafal', terakhir: '2026-12-24' } } } })
  );
  assert.deepEqual(lama.hariLatihan, ['2026-12-24'], 'cadangan tanpa hariLatihan tetap terbuka');

  const kotor = parseImportedProgress(
    JSON.stringify({
      skor: 1,
      hariLatihan: ['2026-12-22', 'x', '2026-02-30', 3, '2026-12-22', '2026-12-21', null],
      progress: { 'an-nas': { 1: { status: 'hafal', terakhir: '2026-12-24' } } },
    })
  );
  assert.deepEqual(kotor.hariLatihan, ['2026-12-21', '2026-12-22', '2026-12-24']);

  // Ekspor (lewat DOM tiruan) lalu impor: hariLatihan harus ikut.
  let blob = null;
  const link = { href: '', download: '', rel: '', click() {} };
  globalThis.document = {
    createElement: () => link,
    body: { appendChild() {}, removeChild() {} },
  };
  globalThis.window = { setTimeout: () => 0 };
  const asliCreate = URL.createObjectURL;
  const asliRevoke = URL.revokeObjectURL;
  URL.createObjectURL = (b) => {
    blob = b;
    return 'blob:test';
  };
  URL.revokeObjectURL = () => {};
  try {
    const state = parseImportedProgress(
      JSON.stringify({
        skor: 5,
        hariLatihan: ['2026-12-26', '2026-12-27'],
        progress: { 'al-fatihah': { 1: { status: 'hafal', terakhir: '2026-12-27' } } },
      })
    );
    exportProgressToFile(state);
    assert.ok(blob, 'blob cadangan dibuat');
    const teks = await blob.text();
    const kembali = parseImportedProgress(teks);
    assert.deepEqual(kembali.hariLatihan, ['2026-12-26', '2026-12-27']);
    assert.deepEqual(kembali.progress, state.progress);
  } finally {
    URL.createObjectURL = asliCreate;
    URL.revokeObjectURL = asliRevoke;
    delete globalThis.document;
    delete globalThis.window;
  }
});

test('susunTertunda: cadangan lama terbaca, nilai disaring, simpan-muat bolak-balik', () => {
  const lama = parseImportedProgress('{"progres":{"an-nas":{"1":{"status":"hafal"}}}}');
  assert.deepEqual(lama.susunTertunda, {}, 'cadangan lama tanpa susunTertunda tetap terbaca');

  const kotor = parseImportedProgress(
    JSON.stringify({
      skor: 5,
      susunTertunda: {
        'an-nas:1': { placedCount: 1, lives: 2, kesalahan: 1, wrongArab: 'قُلْ' },
        'an-nas:2': { placedCount: 0, lives: 3, kesalahan: 0, wrongArab: null },
        'an-nas:3': { placedCount: -1, lives: 2, kesalahan: 0 },
        'an-nas:4': { placedCount: 0, lives: 9, kesalahan: 0 },
        'bukan kunci': { placedCount: 1, lives: 2, kesalahan: 0 },
        'an-nas:5': { placedCount: 2, lives: 0, kesalahan: 3, wrongArab: '' },
      },
    })
  );
  assert.deepEqual(kotor.susunTertunda, {
    'an-nas:1': { placedCount: 1, lives: 2, kesalahan: 1, wrongArab: 'قُلْ' },
    'an-nas:5': { placedCount: 2, lives: 0, kesalahan: 3, wrongArab: null },
  });

  const simpanan = new Map();
  globalThis.window = {
    localStorage: {
      getItem: (k) => simpanan.get(k) ?? null,
      setItem: (k, v) => simpanan.set(k, v),
    },
  };
  try {
    const s = loadProgressState();
    s.susunTertunda = { 'an-nas:1': { placedCount: 1, lives: 2, kesalahan: 1, wrongArab: null } };
    saveProgressState(s);
    assert.deepEqual(loadProgressState().susunTertunda, {
      'an-nas:1': { placedCount: 1, lives: 2, kesalahan: 1, wrongArab: null },
    });
    simpanan.clear();
    simpanan.set(STORAGE_KEY, JSON.stringify({ levelSelesai: ['an-nas:1'] }));
    assert.deepEqual(loadProgressState().susunTertunda, {}, 'state lama tanpa field tetap aman');
  } finally {
    delete globalThis.window;
  }
});
