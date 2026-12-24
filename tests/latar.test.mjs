import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DAFTAR_LATAR,
  ID_LATAR,
  hitungKemajuan,
  memenuhiSyarat,
  sisaSyarat,
  satuanSyarat,
} from '../latar.js';
import { createDefaultPersistedState, parseImportedProgress } from '../storage.js';

const surahs = [
  { id: 'a', ayat: [{ nomor: 1 }, { nomor: 2 }] },
  { id: 'b', ayat: [{ nomor: 1 }, { nomor: 2 }, { nomor: 3 }] },
];

test('hitungKemajuan: ayat hafal dan surah penuh', () => {
  const progress = {
    a: { 1: { status: 'hafal' }, 2: { status: 'hafal' } },
    b: { 1: { status: 'hafal' }, 2: { status: 'ulang' } },
  };
  assert.deepEqual(hitungKemajuan(progress, surahs), { ayat: 3, surah: 1 });
  assert.deepEqual(hitungKemajuan({}, surahs), { ayat: 0, surah: 0 });
  assert.deepEqual(hitungKemajuan(undefined, undefined), { ayat: 0, surah: 0 });
});

test('syarat latar: ayat, surah, dan latar bawaan', () => {
  const km = { ayat: 5, surah: 0 };
  assert.equal(memenuhiSyarat(null, km), true);
  assert.equal(memenuhiSyarat({ jenis: 'ayat', jumlah: 5 }, km), true);
  assert.equal(memenuhiSyarat({ jenis: 'ayat', jumlah: 50 }, km), false);
  assert.equal(memenuhiSyarat({ jenis: 'surah', jumlah: 1 }, km), false);
  assert.equal(sisaSyarat({ jenis: 'ayat', jumlah: 50 }, km), 45);
  assert.equal(sisaSyarat({ jenis: 'surah', jumlah: 1 }, km), 1);
  assert.equal(sisaSyarat(null, km), 0);
  assert.equal(satuanSyarat({ jenis: 'surah', jumlah: 1 }), 'surah');
  assert.equal(satuanSyarat({ jenis: 'ayat', jumlah: 5 }), 'ayat');
});

test('daftar latar: enam pilihan, id unik, kertas terbuka sejak awal', () => {
  assert.equal(DAFTAR_LATAR.length, 6);
  assert.equal(new Set(ID_LATAR).size, ID_LATAR.length);
  assert.equal(DAFTAR_LATAR[0].id, 'kertas');
  assert.equal(DAFTAR_LATAR[0].syarat, null);
  assert.deepEqual(
    DAFTAR_LATAR.slice(1).map((l) => [l.id, l.syarat.jenis, l.syarat.jumlah]),
    [
      ['taman', 'ayat', 3],
      ['langit', 'surah', 1],
      ['senja', 'ayat', 20],
      ['malam', 'surah', 8],
      ['fajar', 'surah', 20],
    ]
  );
});

test('ambang latar berurutan dan tidak bertumpuk', () => {
  const km = (ayat, surah) => ({ ayat, surah });
  const syarat = (i) => DAFTAR_LATAR[i].syarat;
  // Mobil-Mobilan vs Panahan: 3 ayat dulu, surah penuh (An-Nas 6 ayat) kemudian.
  assert.equal(memenuhiSyarat(syarat(1), km(3, 0)), true);
  assert.equal(memenuhiSyarat(syarat(2), km(3, 0)), false);
  assert.equal(memenuhiSyarat(syarat(2), km(6, 1)), true);
  // Renang (20 ayat) belum cukup untuk Layang-Layang (8 surah penuh = 39 ayat).
  assert.equal(memenuhiSyarat(syarat(3), km(20, 4)), true);
  assert.equal(memenuhiSyarat(syarat(4), km(20, 4)), false);
  // Layang-Layang terbuka di 8 surah penuh; Sepeda baru di 20 surah penuh (138 ayat).
  assert.equal(memenuhiSyarat(syarat(4), km(39, 8)), true);
  assert.equal(memenuhiSyarat(syarat(5), km(39, 8)), false);
  assert.equal(memenuhiSyarat(syarat(5), km(138, 20)), true);
});

test('state baru memakai latar kertas', () => {
  const state = createDefaultPersistedState();
  assert.equal(state.latar, 'kertas');
  assert.deepEqual(state.latarTerbuka, ['kertas']);
});

test('impor menyaring latar yang tidak dikenal', () => {
  const state = parseImportedProgress(
    '{"skor":0,"latar":"neon","latarTerbuka":["taman","neon",123,"__proto__"]}'
  );
  assert.equal(state.latar, 'kertas');
  assert.deepEqual(state.latarTerbuka, ['kertas', 'taman']);
});

test('impor mempertahankan latar terbuka yang sah', () => {
  const state = parseImportedProgress('{"skor":0,"latar":"taman","latarTerbuka":["taman"]}');
  assert.equal(state.latar, 'taman');
  assert.deepEqual(state.latarTerbuka, ['kertas', 'taman']);
});

test('latar yang belum terbuka tidak bisa dipakai lewat impor', () => {
  const state = parseImportedProgress('{"skor":0,"latar":"malam","latarTerbuka":["taman"]}');
  assert.equal(state.latar, 'kertas');
});
