import test from 'node:test';
import assert from 'node:assert/strict';
import { antreanHariIni, bintangCapaian, hariTerlambat, jadwalkan, mingguan } from '../murajaah.js';
import { parseImportedProgress } from '../storage.js';

test('jadwal naik 1-3-7 hari bila diingat, kembali ke awal bila lupa', () => {
  let e = jadwalkan(undefined, true, '2026-01-01');
  assert.equal(hariTerlambat(e, '2026-01-01'), null);
  assert.equal(hariTerlambat(e, '2026-01-02'), 0);
  e = jadwalkan(e, true, '2026-01-02');
  assert.equal(e.tingkat, 1);
  assert.equal(hariTerlambat(e, '2026-01-04'), null);
  assert.equal(hariTerlambat(e, '2026-01-05'), 0);
  assert.equal(jadwalkan(e, true, '2026-01-02').tingkat, 1, 'ditandai dua kali tidak naik');
  assert.equal(jadwalkan(e, false, '2026-01-05').tingkat, 0);
});

test('data lama tanpa tanggal dan status ulang langsung jatuh tempo', () => {
  const surah = [{ id: 'a', ayat: [{ nomor: 1 }, { nomor: 2 }, { nomor: 3 }] }];
  const progress = { a: { 1: { status: 'hafal' }, 2: { status: 'belum' }, 3: { status: 'ulang' } } };
  assert.deepEqual(antreanHariIni(progress, surah, '2026-01-01').map((x) => x.index), [2, 0]);
});

test('jadwal ikut tersimpan lewat impor, nilai rusak dibuang', () => {
  const s = parseImportedProgress(
    '{"progres":{"an-nas":{"1":{"status":"hafal","tingkat":2,"terakhir":"2026-01-01"},"2":{"status":"hafal","tingkat":99,"terakhir":"<x>"}}}}'
  );
  assert.deepEqual(s.progress['an-nas'][1], { status: 'hafal', repeats: 0, tingkat: 2, terakhir: '2026-01-01' });
  assert.deepEqual(s.progress['an-nas'][2], { status: 'hafal', repeats: 0 });
});

test('ayat lupa masuk sesi pertama walau banyak ayat lain terlambat', () => {
  const ayat = Array.from({ length: 11 }, (_, i) => ({ nomor: i + 1 }));
  const a = Object.fromEntries(ayat.map((x) => [x.nomor, { status: 'hafal', terakhir: '2026-01-01' }]));
  a[11] = { status: 'ulang' };
  const antrean = antreanHariIni({ a }, [{ id: 'a', ayat }], '2026-03-01');
  assert.equal(antrean[0].index, 10);
});

test('bintang mingguan: tujuh hari berakhir hari ini, terisi bila ada latihan', () => {
  const progress = {
    'an-nas': {
      1: { status: 'hafal', terakhir: '2026-03-01' },
      2: { status: 'ulang', terakhir: '2026-03-03' },
      3: { status: 'hafal' },
    },
  };
  const hari = mingguan(progress, new Date(2026, 2, 4, 10));
  assert.equal(hari.length, 7);
  assert.equal(hari[6].tanggal, '2026-03-04');
  assert.equal(hari[6].nama, 'Rab');
  assert.equal(hari[6].iniHari, true);
  assert.deepEqual(hari.map((h) => h.terisi), [false, false, false, true, false, true, false]);
});

test('bintang mingguan: tanpa progres tetap tujuh hari dan tidak ada yang terisi', () => {
  const hari = mingguan(undefined, new Date(2026, 0, 2, 8));
  assert.equal(hari.length, 7);
  assert.equal(hari[0].tanggal, '2025-12-27');
  assert.equal(hari[6].tanggal, '2026-01-02');
  assert.ok(hari.every((h) => h.terisi === false));
});

test('bintang capaian: persentase ayat jadi 0–5 bintang', () => {
  assert.equal(bintangCapaian(0, 3), 0);
  assert.equal(bintangCapaian(1, 3), 2);
  assert.equal(bintangCapaian(2, 3), 3);
  assert.equal(bintangCapaian(3, 3), 5);
  assert.equal(bintangCapaian(1, 6), 1);
  assert.equal(bintangCapaian(3, 6), 3);
  assert.equal(bintangCapaian(5, 6), 4);
  assert.equal(bintangCapaian(6, 6), 5);
  assert.equal(bintangCapaian(0, 0), 0);
  assert.equal(bintangCapaian(-2, 6), 0);
  assert.equal(bintangCapaian(99, 6), 5);
});
