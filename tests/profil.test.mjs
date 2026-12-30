// Tes mesin profil anak bagian A (tanpa tampilan).
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  KUNCI_PROFIL,
  KUNCI_STATE_UTAMA,
  daftarProfil,
  hapusProfil,
  kunciState,
  kunciStateAktif,
  pilihProfil,
  profilAktif,
  tambahProfil,
  gantiNama,
} from '../data/profil.js';
import {
  STORAGE_KEY,
  exportProgressToFile,
  loadProgressState,
  saveProgressState,
} from '../storage.js';

function pasangPenyimpanan(awal = {}) {
  const simpanan = new Map(Object.entries(awal));
  globalThis.window = {
    localStorage: {
      getItem: (k) => (simpanan.has(k) ? simpanan.get(k) : null),
      setItem: (k, v) => simpanan.set(k, String(v)),
    },
    setTimeout: () => 0,
  };
  return simpanan;
}

function lepasPenyimpanan() {
  delete globalThis.window;
}

test('kunci state: utama memakai kunci lama, profil lain memakai akhiran', () => {
  assert.equal(KUNCI_STATE_UTAMA, 'hafalan_juz30_state_v2');
  assert.equal(kunciState('utama'), STORAGE_KEY);
  assert.equal(kunciState(), STORAGE_KEY);
  assert.equal(kunciState('p1'), 'hafalan_juz30_state_v2__p1');
  assert.equal(kunciState('../jahat'), STORAGE_KEY);
  assert.equal(kunciState(null), STORAGE_KEY);
});

test('tanpa kunci profil: aplikasi berjalan persis seperti sekarang', () => {
  const lama = { skor: 37, levelSelesai: ['an-nas:1'], presetAnak: 'dampingi' };
  const simpanan = pasangPenyimpanan({ [STORAGE_KEY]: JSON.stringify(lama) });
  try {
    assert.deepEqual(daftarProfil(), [{ id: 'utama', nama: 'Utama' }]);
    assert.deepEqual(profilAktif(), { id: 'utama', nama: 'Utama' });
    assert.equal(kunciStateAktif(), STORAGE_KEY);
    const s = loadProgressState();
    assert.equal(s.skor, 37);
    assert.deepEqual(s.levelSelesai, ['an-nas:1']);
    assert.equal(s.presetAnak, 'dampingi');
    saveProgressState(s);
    assert.equal(simpanan.has(KUNCI_PROFIL), false, 'kunci profil tidak ditulis sendiri');
    assert.equal([...simpanan.keys()].filter((k) => k.includes('__')).length, 0);
    assert.equal(loadProgressState().skor, 37);
  } finally {
    lepasPenyimpanan();
  }
});

test('kunci profil rusak atau aneh kembali ke "utama"', () => {
  const rusak = [
    '{bukan json',
    'null',
    '[]',
    JSON.stringify({ aktif: 'utama', daftar: [] }),
    JSON.stringify({ aktif: 'utama', daftar: [{ id: 'p1', nama: 'Kakak' }] }),
    JSON.stringify({ aktif: 'utama', daftar: [{ id: 'utama', nama: 'Utama' }, { id: 'utama', nama: 'Duplikat' }] }),
    JSON.stringify({ aktif: 'utama', daftar: [{ id: 'utama', nama: '' }] }),
    JSON.stringify({ aktif: 'utama', daftar: [{ id: 'utama', nama: 'a'.repeat(13) }] }),
    JSON.stringify({ aktif: 'utama', daftar: [{ id: '../jahat', nama: 'Utama' }] }),
    JSON.stringify({ aktif: 'utama', daftar: [{ id: 'utama', nama: 'Utama' }, { id: 'p1', nama: 'A' }, { id: 'p2', nama: 'B' }, { id: 'p3', nama: 'C' }, { id: 'p4', nama: 'D' }] }),
  ];
  for (const teks of rusak) {
    const simpanan = pasangPenyimpanan({ [KUNCI_PROFIL]: teks, [STORAGE_KEY]: '{"skor":9}' });
    try {
      assert.deepEqual(daftarProfil(), [{ id: 'utama', nama: 'Utama' }], `rusak: ${teks}`);
      assert.deepEqual(profilAktif(), { id: 'utama', nama: 'Utama' });
      assert.equal(kunciStateAktif(), STORAGE_KEY);
      assert.equal(loadProgressState().skor, 9);
    } finally {
      lepasPenyimpanan();
    }
  }
  // aktif yang tidak dikenal jatuh ke "utama" tanpa membuang daftar yang sah.
  const simpanan = pasangPenyimpanan({
    [KUNCI_PROFIL]: JSON.stringify({ aktif: 'p9', daftar: [{ id: 'utama', nama: 'Utama' }, { id: 'p1', nama: 'Kakak' }] }),
  });
  try {
    assert.deepEqual(profilAktif(), { id: 'utama', nama: 'Utama' });
    assert.equal(daftarProfil().length, 2);
    assert.equal(kunciStateAktif(), STORAGE_KEY);
  } finally {
    lepasPenyimpanan();
  }
});

test('nama 1–12 karakter dan batas maksimal 4 profil', () => {
  const simpanan = pasangPenyimpanan();
  try {
    assert.equal(tambahProfil(''), null);
    assert.equal(tambahProfil('   '), null);
    assert.equal(tambahProfil('a'.repeat(13)), null);
    assert.equal(tambahProfil(7), null);
    assert.equal(daftarProfil().length, 1);

    assert.deepEqual(tambahProfil(' K '), { id: 'p1', nama: 'K' });
    assert.deepEqual(tambahProfil('a'.repeat(12)), { id: 'p2', nama: 'a'.repeat(12) });
    assert.deepEqual(tambahProfil('Adik'), { id: 'p3', nama: 'Adik' });
    assert.equal(tambahProfil('Keempat'), null, 'batas 4 profil');
    assert.equal(daftarProfil().length, 4);

    assert.equal(gantiNama('p1', 'Kakak'), true);
    assert.equal(gantiNama('p1', ''), false);
    assert.equal(gantiNama('p1', 'a'.repeat(13)), false);
    assert.equal(gantiNama('tak-ada', 'B'), false);
    assert.equal(gantiNama('utama', 'Aku'), true);
    assert.equal(daftarProfil()[0].nama, 'Aku');
    assert.equal(daftarProfil()[1].nama, 'Kakak');
    assert.equal(simpanan.has(KUNCI_PROFIL), true);
  } finally {
    lepasPenyimpanan();
  }
});

test('dua profil tidak saling menimpa dan memilih profil aman', () => {
  const simpanan = pasangPenyimpanan();
  try {
    const utamaLama = { skor: 11, levelSelesai: ['an-nas:1'] };
    simpanan.set(STORAGE_KEY, JSON.stringify(utamaLama));
    const kakak = tambahProfil('Kakak');
    assert.ok(kakak);
    assert.equal(pilihProfil('tak-ada'), false);
    assert.equal(pilihProfil(kakak.id), true);
    assert.deepEqual(profilAktif(), kakak);
    assert.equal(kunciStateAktif(), 'hafalan_juz30_state_v2__p1');

    const stateKakak = { ...loadProgressState(), skor: 99, levelSelesai: ['an-naba:1'] };
    saveProgressState(stateKakak);
    assert.equal(loadProgressState().skor, 99);
    assert.equal(JSON.parse(simpanan.get(STORAGE_KEY)).skor, 11, 'utama tidak tertimpa');

    assert.equal(pilihProfil('utama'), true);
    assert.equal(loadProgressState().skor, 11);
    assert.deepEqual(loadProgressState().levelSelesai, ['an-nas:1']);
    assert.equal(JSON.parse(simpanan.get('hafalan_juz30_state_v2__p1')).skor, 99, 'kakak tidak tertimpa');

    assert.equal(pilihProfil(kakak.id), true);
    assert.equal(loadProgressState().skor, 99);
  } finally {
    lepasPenyimpanan();
  }
});

test('hapus profil: utama tidak bisa dihapus, kunci lain tidak disentuh', () => {
  const simpanan = pasangPenyimpanan();
  try {
    simpanan.set(STORAGE_KEY, '{"skor":3}');
    const a = tambahProfil('Kakak');
    const b = tambahProfil('Adik');
    simpanan.set(`hafalan_juz30_state_v2__${a.id}`, '{"skor":40}');
    simpanan.set(`hafalan_juz30_state_v2__${b.id}`, '{"skor":50}');
    simpanan.set('kunci-lain', 'utuh');
    const sebelum = new Map(simpanan);
    sebelum.delete(KUNCI_PROFIL);

    assert.equal(hapusProfil('utama'), false);
    assert.equal(hapusProfil('tak-ada'), false);
    assert.equal(pilihProfil(b.id), true);
    assert.equal(hapusProfil(b.id), true);
    assert.deepEqual(profilAktif(), { id: 'utama', nama: 'Utama' }, 'aktif kembali ke utama');
    assert.deepEqual(daftarProfil().map((p) => p.id), ['utama', a.id]);
    for (const [k, v] of sebelum) {
      assert.equal(simpanan.get(k), v, `kunci ${k} tidak berubah`);
    }
    assert.equal(loadProgressState().skor, 3);
  } finally {
    lepasPenyimpanan();
  }
});

test('ekspor hanya memakai state profil aktif', async () => {
  const simpanan = pasangPenyimpanan();
  const asli = {
    createObjectURL: URL.createObjectURL,
    revokeObjectURL: URL.revokeObjectURL,
    document: globalThis.document,
  };
  let tertangkap = null;
  try {
    const kakak = tambahProfil('Kakak');
    simpanan.set(STORAGE_KEY, JSON.stringify({ skor: 7 }));
    simpanan.set(`hafalan_juz30_state_v2__${kakak.id}`, JSON.stringify({ skor: 88, progress: { 'an-naba': { 1: { status: 'hafal' } } } }));
    assert.equal(pilihProfil(kakak.id), true);

    URL.createObjectURL = (blob) => { tertangkap = blob; return 'blob:uji'; };
    URL.revokeObjectURL = () => {};
    globalThis.document = {
      createElement: () => ({ click() {}, remove() {} }),
      body: { appendChild() {}, removeChild() {} },
    };
    const nama = exportProgressToFile(loadProgressState());
    assert.match(nama, /^hafalan-juz30-progres-kakak-\d{4}-\d{2}-\d{2}\.json$/);
    const isi = JSON.parse(await tertangkap.text());
    assert.equal(isi.skor, 88);
    assert.equal(isi.progres['an-naba']?.['1']?.status, 'hafal');
    assert.equal(isi.progres['an-nas'], undefined, 'progres utama tidak ikut ekspor');
    assert.equal(JSON.stringify(isi).includes('Kakak'), false, 'ekspor tidak memuat daftar profil');
  } finally {
    URL.createObjectURL = asli.createObjectURL;
    URL.revokeObjectURL = asli.revokeObjectURL;
    if (asli.document === undefined) delete globalThis.document;
    else globalThis.document = asli.document;
    lepasPenyimpanan();
  }
});

test('migrasi v1 tetap jalan pada profil utama', () => {
  const simpanan = pasangPenyimpanan({ hafalan_juz30_state_v1: '{"skor":5,"mode":"baca"}' });
  try {
    const s = loadProgressState();
    assert.equal(s.skor, 5);
    assert.equal(s.mode, 'baca');
    assert.equal(simpanan.has(STORAGE_KEY), true);
  } finally {
    lepasPenyimpanan();
  }
});
