// Penjaga rilis: semua berkas yang dipakai aplikasi harus ikut tersalin oleh
// langkah "Siapkan direktori statis PWA" di deploy.yml. Tanpa ini, berkas baru
// bisa lolos tes tetapi hilang di situs, dan aplikasi gagal terbuka.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('../', import.meta.url));
const baca = (p) => readFile(path.join(ROOT, p), 'utf8');

async function yangDisalin() {
  const yml = await baca('.github/workflows/deploy.yml');
  const baris = yml.split('\n').find((b) => /cp -r .*_site\/?\s*$/.test(b));
  assert.ok(baris, 'baris "cp -r ... _site/" ada di deploy.yml');
  return new Set(baris.trim().split(/\s+/).slice(2, -1));
}
const ikut = (salin, berkas) => salin.has(berkas) || salin.has(berkas.split('/')[0]);

async function imporBeruntun(awal) {
  const temu = new Set();
  const antre = [awal];
  while (antre.length) {
    const berkas = antre.pop();
    if (temu.has(berkas)) continue;
    temu.add(berkas);
    const kode = await baca(berkas);
    for (const m of kode.matchAll(/(?:from|import)\s*\(?\s*['"](\.{1,2}\/[^'"]+)['"]/g)) {
      antre.push(path.posix.join(path.posix.dirname(berkas), m[1]));
    }
  }
  return temu;
}

test('rilis: semua modul yang diimpor app.js ikut tersalin', async () => {
  const salin = await yangDisalin();
  const modul = await imporBeruntun('app.js');
  assert.ok(modul.size > 5, 'impor terbaca');
  assert.deepEqual([...modul].filter((b) => !ikut(salin, b)), []);
});

test('rilis: semua aset PRECACHE_ASSETS ikut tersalin', async () => {
  const salin = await yangDisalin();
  const sw = await baca('sw.js');
  const daftar = /PRECACHE_ASSETS = \[([\s\S]*?)\]/.exec(sw)[1];
  const aset = [...daftar.matchAll(/'\.\/([^']+)'/g)].map((m) => m[1]);
  assert.ok(aset.length > 20, 'daftar aset terbaca');
  assert.deepEqual(aset.filter((b) => !ikut(salin, b)), []);
});

// Gambar pratinjau tautan (og:image) harus bisa diambil dari alamat aplikasi,
// ada di repo, ikut tersalin di deploy, dan cukup ringan untuk perayap tautan.
test('rilis: og:image ada, di alamat aplikasi, ikut tersalin, di bawah 300 KB', async () => {
  const APLIKASI = 'https://421zona.github.io/murajaah-play/';
  const html = await baca('index.html');
  const cocok = /<meta\s+property="og:image"\s+content="([^"]+)"/.exec(html);
  assert.ok(cocok, 'meta og:image ada di index.html');
  const alamat = cocok[1];
  assert.ok(
    alamat.startsWith(APLIKASI),
    `alamat og:image berawalan ${APLIKASI} (dapat: ${alamat})`
  );
  const berkas = alamat.slice(APLIKASI.length);
  const isi = await readFile(path.join(ROOT, berkas));
  assert.ok(isi.length > 0, `${berkas} tidak kosong`);
  assert.ok(
    isi.length < 300 * 1024,
    `${berkas} di bawah 300 KB (dapat: ${isi.length} bita)`
  );
  const salin = await yangDisalin();
  assert.ok(ikut(salin, berkas), `folder ${berkas.split('/')[0]}/ ikut tersalin di deploy.yml`);
});
