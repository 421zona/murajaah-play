import test from 'node:test';
import assert from 'node:assert/strict';
import {
  antreanHariIni,
  bintangCapaian,
  catatSalahSusun,
  hapusSalahSusun,
  hariBeruntun,
  hariTerlambat,
  jadwalkan,
  mingguan,
  salahSusunHariIni,
  statusSetelahSusun,
  tambahHariLatihan,
} from '../murajaah.js';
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

test('bintang mingguan: Senin 3 ayat, Selasa mengulang ayat yang sama, keduanya menyala', () => {
  const progress = {};
  let hariLatihan = [];
  const catat = (tanggal, daftar) => {
    for (const nomor of daftar) {
      const lama = progress['an-nas']?.[nomor];
      progress['an-nas'] = progress['an-nas'] || {};
      progress['an-nas'][nomor] = jadwalkan(lama, tanggal === '2026-12-21', tanggal);
      hariLatihan = tambahHariLatihan(hariLatihan, tanggal);
    }
  };
  catat('2026-12-21', ['1', '2', '3']); // Senin
  catat('2026-12-22', ['1']); // Selasa: ayat 1 diulang (lupa)
  const hari = mingguan(progress, new Date(2026, 11, 22, 9), 7, hariLatihan);
  assert.deepEqual(hari.map((h) => h.terisi), [false, false, false, false, false, true, true]);
  assert.equal(progress['an-nas']['1'].terakhir, '2026-12-22');
  assert.deepEqual(hariLatihan, ['2026-12-21', '2026-12-22']);
});

test('bintang mingguan: latihan Al-Fatihah (luar Juz 30) menyalakan bintang', () => {
  const progress = { 'al-fatihah': { 1: { status: 'hafal', tingkat: 0, terakhir: '2026-12-27' } } };
  const hari = mingguan(progress, new Date(2026, 11, 27, 9), 7, ['2026-12-27']);
  assert.equal(hari[6].terisi, true);
  const hanyaDariHariLatihan = mingguan({}, new Date(2026, 11, 27, 9), 7, ['2026-12-24']);
  assert.equal(hanyaDariHariLatihan[3].terisi, true);
});

test('hari berturut-turut: dihitung melewati pergantian bulan, 0 bila terputus', () => {
  const hariLatihan = ['2026-12-29', '2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02'];
  assert.equal(hariBeruntun(hariLatihan, '2027-01-02'), 5);
  assert.equal(hariBeruntun(hariLatihan, '2027-01-03'), 0, 'hari ini belum latihan: tidak ada kalimat');
  assert.equal(hariBeruntun(['2027-01-02'], '2027-01-02'), 1, 'satu hari belum perlu tulisan');
  assert.equal(hariBeruntun(['2026-12-30', '2027-01-01', '2027-01-02'], '2027-01-02'), 2);
  assert.equal(hariBeruntun([], '2027-01-02'), 0);
});

test('hariLatihan: nilai rusak dibuang, unik, urut naik, simpan 60 terakhir', () => {
  const kotor = ['2026-12-05', 'bukan', '2026-02-30', 7, null, '2026-12-05', '2026-13-01', '2026-12-01'];
  assert.deepEqual(tambahHariLatihan(kotor, '2026-12-06'), ['2026-12-01', '2026-12-05', '2026-12-06']);
  const banyak = Array.from({ length: 70 }, (_, i) => {
    const d = new Date(2026, 0, 1 + i);
    const p = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
  }).reverse();
  const rapi = tambahHariLatihan(banyak, '2026-03-12');
  assert.equal(rapi.length, 60);
  assert.equal(rapi[0], '2026-01-12');
  assert.equal(rapi[59], '2026-03-12');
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

test('status setelah Susun: tanpa salah jadi hafal, ada salah jadi perlu diulang', () => {
  const bersih = statusSetelahSusun({ kesalahan: 0, statusLama: null });
  assert.deepEqual(bersih, { status: 'hafal', pesan: 'Selesai disusun, besok kita uji' });

  for (const n of [1, 2, 3]) {
    const ulang = statusSetelahSusun({ kesalahan: n, statusLama: 'belum' });
    assert.equal(ulang.status, 'ulang');
    assert.match(ulang.pesan, new RegExp(`${n} kesalahan`));
    assert.match(ulang.pesan, /sudah tercatat.*nanti kita ulang lagi/);
  }
});

test('status setelah Susun: ayat yang sudah hafal tidak turun walau ada kesalahan', () => {
  for (const statusLama of ['hafal', 'ulang', undefined]) {
    const hasil = statusSetelahSusun({ kesalahan: 2, statusLama });
    assert.equal(hasil.status, statusLama === 'hafal' ? 'hafal' : 'ulang');
  }
  assert.equal(statusSetelahSusun().status, 'hafal', 'tanpa argumen dianggap bebas kesalahan');
  assert.equal(statusSetelahSusun({ kesalahan: -3 }).status, 'hafal');
});

test('catatSalahSusun: menambah di hari yang sama, nol lagi di hari berikutnya', () => {
  let map = {};
  map = catatSalahSusun(map, 'an-nas:1', '2026-12-25');
  map = catatSalahSusun(map, 'an-nas:1', '2026-12-25');
  map = catatSalahSusun(map, 'an-nas:2', '2026-12-25');
  map = catatSalahSusun(map, 'an-nas:1', '2026-12-26');
  assert.deepEqual(map['an-nas:1'], { tanggal: '2026-12-26', jumlah: 1 });
  assert.equal(salahSusunHariIni(map, 'an-nas:1', '2026-12-26'), 1);
  assert.equal(salahSusunHariIni(map, 'an-nas:1', '2026-12-25'), 0, 'tanggal lain dianggap nol');
  assert.equal(salahSusunHariIni(map, 'an-nas:2', '2026-12-26'), 0, 'hari berbeda = nol');
  assert.equal(salahSusunHariIni(map, 'an-nas:9', '2026-12-26'), 0);
  assert.equal(salahSusunHariIni(null, 'an-nas:1', '2026-12-26'), 0);

  const asal = { 'an-nas:1': { tanggal: '2026-12-25', jumlah: 2 } };
  const dua = catatSalahSusun(asal, 'an-nas:1', '2026-12-25');
  assert.deepEqual(dua['an-nas:1'], { tanggal: '2026-12-25', jumlah: 3 });
  assert.deepEqual(asal['an-nas:1'], { tanggal: '2026-12-25', jumlah: 2 }, 'map lama tidak diubah');
});

test('kesalahan hari ini tidak nol walau susunan diulang; "Ingat" menghapusnya', () => {
  const kunci = 'an-nas:1';
  const hari = '2026-12-25';
  let map = catatSalahSusun({}, kunci, hari);

  // "Mulai ulang susunan"/"Ulangi ayat": kesalahan permainan kembali 0, catatan hari ini tetap.
  const setelahUlang = statusSetelahSusun({
    kesalahan: Math.max(0, salahSusunHariIni(map, kunci, hari)),
    statusLama: 'belum',
  });
  assert.equal(setelahUlang.status, 'ulang');
  assert.match(setelahUlang.pesan, /1 kesalahan/);

  // Salah lagi setelah diulang -> terhitung 2.
  map = catatSalahSusun(map, kunci, hari);
  assert.equal(salahSusunHariIni(map, kunci, hari), 2);
  const dua = statusSetelahSusun({ kesalahan: salahSusunHariIni(map, kunci, hari), statusLama: 'ulang' });
  assert.equal(dua.status, 'ulang');
  assert.match(dua.pesan, /2 kesalahan/);

  // Dijawab "Ingat" di sesi ulang -> catatan dihapus, susunan bersih berikutnya jadi hafal.
  map = hapusSalahSusun(map, kunci);
  assert.equal(salahSusunHariIni(map, kunci, hari), 0);
  assert.deepEqual(
    statusSetelahSusun({ kesalahan: salahSusunHariIni(map, kunci, hari), statusLama: 'hafal' }),
    { status: 'hafal', pesan: 'Selesai disusun, besok kita uji' }
  );

  // Ayat yang sudah hafal tidak turun walau catatan salah masih ada.
  const hafal = statusSetelahSusun({ kesalahan: 3, statusLama: 'hafal' });
  assert.equal(hafal.status, 'hafal');
  assert.deepEqual(hapusSalahSusun({ 'an-nas:1': { tanggal: hari, jumlah: 1 } }, 'an-nas:2'), {
    'an-nas:1': { tanggal: hari, jumlah: 1 },
  });
});
