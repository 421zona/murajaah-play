// Tes A10 bagian mesin: hapus profil ikut membuang kunci state-nya, dan
// nama berkas cadangan memuat nama profil.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  KUNCI_PROFIL,
  hapusProfil,
  hapusProfilDenganData,
  pilihProfil,
  tambahProfil,
} from '../data/profil.js';
import { STORAGE_KEY, akhiranNamaProfil, exportProgressToFile } from '../storage.js';

function pasangPenyimpanan(awal = {}) {
  const simpanan = new Map(Object.entries(awal));
  globalThis.window = {
    localStorage: {
      getItem: (k) => (simpanan.has(k) ? simpanan.get(k) : null),
      setItem: (k, v) => simpanan.set(k, String(v)),
      removeItem: (k) => simpanan.delete(k),
    },
    setTimeout: () => 0,
  };
  return simpanan;
}

function lepasPenyimpanan() {
  delete globalThis.window;
}

function siapkanEkspor() {
  const asli = {
    createObjectURL: URL.createObjectURL,
    revokeObjectURL: URL.revokeObjectURL,
    document: globalThis.document,
  };
  let blob = null;
  URL.createObjectURL = (b) => {
    blob = b;
    return 'blob:uji';
  };
  URL.revokeObjectURL = () => {};
  globalThis.document = {
    createElement: () => ({ click() {}, remove() {} }),
    body: { appendChild() {}, removeChild() {} },
  };
  return {
    baca: () => blob,
    pulihkan: () => {
      URL.createObjectURL = asli.createObjectURL;
      URL.revokeObjectURL = asli.revokeObjectURL;
      if (asli.document === undefined) delete globalThis.document;
      else globalThis.document = asli.document;
    },
  };
}

test('A10: hapus profil lewat tampilan ikut membuang kunci state-nya, kunci lain aman', () => {
  const simpanan = pasangPenyimpanan({
    [STORAGE_KEY]: JSON.stringify({ skor: 1 }),
    lain: 'jangan-sentuh',
  });
  try {
    const kakak = tambahProfil('Kakak');
    const kakakKunci = `hafalan_juz30_state_v2__${kakak.id}`;
    simpanan.set(kakakKunci, JSON.stringify({ skor: 42 }));
    assert.equal(pilihProfil(kakak.id), true);

    assert.equal(hapusProfilDenganData('utama'), false, 'utama tidak bisa dihapus');
    assert.equal(simpanan.has(STORAGE_KEY), true);

    assert.equal(hapusProfilDenganData(kakak.id), true);
    assert.equal(simpanan.has(kakakKunci), false, 'kunci state anak ikut dibuang');
    assert.equal(simpanan.has('lain'), true, 'kunci lain tidak disentuh');
    assert.equal(simpanan.has(STORAGE_KEY), true, 'state utama utuh');
    const daftar = JSON.parse(simpanan.get(KUNCI_PROFIL));
    assert.equal(daftar.daftar.length, 1);
    assert.equal(daftar.aktif, 'utama');
  } finally {
    lepasPenyimpanan();
  }
});

test('A10: hapusProfil (mesin A9) tetap tidak menyentuh kunci state', () => {
  const simpanan = pasangPenyimpanan();
  try {
    const kakak = tambahProfil('Kakak');
    const kunci = `hafalan_juz30_state_v2__${kakak.id}`;
    simpanan.set(kunci, '{"skor":9}');
    assert.equal(hapusProfil(kakak.id), true);
    assert.equal(simpanan.get(kunci), '{"skor":9}');
  } finally {
    lepasPenyimpanan();
  }
});

test('A10: nama berkas cadangan memuat nama profil; satu profil "Utama" tetap nama lama', () => {
  const simpanan = pasangPenyimpanan();
  const ekspor = siapkanEkspor();
  try {
    assert.equal(akhiranNamaProfil(), '', 'tanpa kunci profil: nama berkas lama');
    const kakak = tambahProfil('Kakak');
    assert.equal(akhiranNamaProfil(), '-utama', 'dua profil, yang aktif Utama');
    assert.equal(pilihProfil(kakak.id), true);
    assert.equal(akhiranNamaProfil(), '-kakak');
    const nama = exportProgressToFile({ skor: 3 });
    assert.match(nama, /^hafalan-juz30-progres-kakak-\d{4}-\d{2}-\d{2}\.json$/);
    assert.ok(ekspor.baca(), 'berkas cadangan tetap dibuat');
  } finally {
    ekspor.pulihkan();
    lepasPenyimpanan();
  }
});

test('A10: nama profil dengan spasi dan tanda dibersihkan jadi slug aman', () => {
  const simpanan = pasangPenyimpanan();
  try {
    const anak = tambahProfil('Abdur Rahman');
    assert.ok(anak);
    pilihProfil(anak.id);
    const akhiran = akhiranNamaProfil();
    assert.equal(akhiran, '-abdur-rahman');
    assert.equal(/^[a-z0-9-]+$/.test(akhiran), true);
    assert.ok(simpanan.size >= 1);
  } finally {
    lepasPenyimpanan();
  }
});
