import test from 'node:test';
import assert from 'node:assert/strict';
import { loadFull, loadJuz30, validateFull, TOTAL_QURAN_AYAT } from '../scripts/verify-data.mjs';

const lengkap = await loadFull();
const juz30 = await loadJuz30();

test('katalog 114 surah dan teks 77 surah Jelajah lengkap tanpa duplikat', () => {
  assert.equal(lengkap.katalog.surah.length, 114);
  const nomor = lengkap.katalog.surah.map((s) => s.nomor).sort((a, b) => a - b);
  assert.deepEqual(nomor, Array.from({ length: 114 }, (_, i) => i + 1));
  assert.equal(new Set(lengkap.katalog.surah.map((s) => s.id)).size, 114);
  assert.equal(lengkap.files.length, 77);
  assert.equal(lengkap.surah.length, 77);
});

test('total Al-Qur\'an 6.236 ayat: 5.672 Jelajah + 564 Juz 30', () => {
  const totalLengkap = lengkap.surah.reduce((n, s) => n + s.ayat.length, 0);
  const totalJuz30 = juz30.surah.reduce((n, s) => n + s.ayat.length, 0);
  assert.equal(totalLengkap, 5672);
  assert.equal(totalLengkap + totalJuz30, TOTAL_QURAN_AYAT);
  assert.equal(
    lengkap.katalog.surah.reduce((n, s) => n + s.jumlahAyat, 0),
    TOTAL_QURAN_AYAT,
  );
});

test('validasi penuh teks, potongan, tajwid, dan pemetaan 30 juz lulus', () => {
  assert.deepEqual(validateFull(lengkap), []);
  const jumlahJuz = new Map();
  for (const s of lengkap.katalog.surah) {
    for (const r of s.juz) jumlahJuz.set(r.juz, (jumlahJuz.get(r.juz) ?? 0) + (r.selesai - r.mulai + 1));
  }
  assert.equal(jumlahJuz.size, 30);
  assert.equal(jumlahJuz.get(30), 564);
  assert.equal([...jumlahJuz.values()].reduce((a, b) => a + b, 0), TOTAL_QURAN_AYAT);
});

test('Al-Fatihah dan At-Taubah tidak menampilkan basmalah ganda', () => {
  const byNomor = new Map(lengkap.surah.map((s) => [s.nomor, s]));
  assert.equal(byNomor.get(1).bismillah, '');
  assert.equal(byNomor.get(9).bismillah, '');
  assert.ok(byNomor.get(2).bismillah);
});
