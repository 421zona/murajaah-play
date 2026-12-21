import test from 'node:test';
import assert from 'node:assert/strict';
import { loadJuz30, validateJuz30, validateShell, TOTAL_SURAH, TOTAL_AYAT } from '../scripts/verify-data.mjs';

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
    });
  }
});

test('setiap file data mencantumkan sumber teks', () => {
  for (const { rel, data } of juz.files) {
    assert.ok(data.sumberTeks || data.sumber, `${rel} tanpa sumber`);
  }
});

test('aset yang dirujuk index.html dan precache sw.js tersedia', async () => {
  const errors = await validateShell();
  assert.deepEqual(errors, []);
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
