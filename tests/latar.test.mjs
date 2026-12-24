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

test('daftar latar: lima pilihan, id unik, kertas terbuka sejak awal', () => {
  assert.equal(DAFTAR_LATAR.length, 5);
  assert.equal(new Set(ID_LATAR).size, ID_LATAR.length);
  assert.equal(DAFTAR_LATAR[0].id, 'kertas');
  assert.equal(DAFTAR_LATAR[0].syarat, null);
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
