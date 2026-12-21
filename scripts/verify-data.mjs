/**
 * Verifikasi integritas data Juz 30 dan aset aplikasi.
 * Jalankan: node scripts/verify-data.mjs
 */
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const DATA_FILES = [
  'data/juz30-sample.json',
  'data/juz30-tengah.json',
  'data/juz30-ramah-anak.json',
];
export const TOTAL_SURAH = 37;
export const TOTAL_AYAT = 564;

export async function loadJuz30(root = ROOT) {
  const files = [];
  const surah = [];
  for (const rel of DATA_FILES) {
    const raw = await readFile(path.join(root, rel), 'utf8');
    const data = JSON.parse(raw);
    files.push({ rel, data });
    for (const s of data.surah ?? []) surah.push(s);
  }
  return { files, surah };
}

/** Mengembalikan daftar pesan error; kosong berarti valid. */
export function validateJuz30({ files, surah }) {
  const errors = [];
  if (surah.length !== TOTAL_SURAH) {
    errors.push(`jumlah surah ${surah.length}, seharusnya ${TOTAL_SURAH}`);
  }
  const nomor = surah.map((s) => s.nomor).sort((a, b) => a - b);
  const unique = new Set(nomor);
  if (unique.size !== nomor.length) errors.push('ada nomor surah ganda');
  if (nomor[0] !== 78 || nomor.at(-1) !== 114) {
    errors.push(`rentang surah ${nomor[0]}-${nomor.at(-1)}, seharusnya 78-114`);
  }
  let totalAyat = 0;
  for (const s of surah) {
    const label = `surah ${s.nomor ?? '?'} (${s.nama ?? 'tanpa nama'})`;
    for (const key of ['id', 'nama', 'namaArab', 'artiNama', 'golongan']) {
      if (!s[key]) errors.push(`${label}: field ${key} kosong`);
    }
    if (!Array.isArray(s.ayat) || s.ayat.length === 0) {
      errors.push(`${label}: tidak punya ayat`);
      continue;
    }
    totalAyat += s.ayat.length;
    if (s.jumlahAyat !== s.ayat.length) {
      errors.push(`${label}: jumlahAyat ${s.jumlahAyat} != ${s.ayat.length} ayat nyata`);
    }
    s.ayat.forEach((a, i) => {
      if (a.nomor !== i + 1) errors.push(`${label}: nomor ayat ${a.nomor} di posisi ${i + 1}`);
      if (typeof a.arab !== 'string' || a.arab.trim() === '') {
        errors.push(`${label} ayat ${a.nomor}: teks arab kosong`);
      }
      if (typeof a.terjemahan !== 'string' || a.terjemahan.trim() === '') {
        errors.push(`${label} ayat ${a.nomor}: terjemahan kosong`);
      }
      if (!Array.isArray(a.potongan) || a.potongan.length === 0) {
        errors.push(`${label} ayat ${a.nomor}: potongan kosong`);
      } else {
        for (const p of a.potongan) {
          if (!p.arab || !p.arti) errors.push(`${label} ayat ${a.nomor}: potongan tanpa arab/arti`);
        }
      }
    });
  }
  if (totalAyat !== TOTAL_AYAT) {
    errors.push(`total ayat ${totalAyat}, seharusnya ${TOTAL_AYAT}`);
  }
  for (const { rel, data } of files) {
    if (!(data.sumberTeks || data.sumber)) errors.push(`${rel}: sumber teks kosong`);
  }
  return errors;
}

/** Cek rujukan aset lokal di index.html dan daftar precache sw.js. */
export async function validateShell(root = ROOT) {
  const errors = [];
  const { existsSync } = await import('node:fs');
  const html = await readFile(path.join(root, 'index.html'), 'utf8');
  for (const m of html.matchAll(/(?:href|src)="\.\/([^"#?]+)"/g)) {
    if (!existsSync(path.join(root, m[1]))) errors.push(`index.html merujuk aset hilang: ${m[1]}`);
  }
  const sw = await readFile(path.join(root, 'sw.js'), 'utf8');
  const block = sw.match(/PRECACHE_ASSETS\s*=\s*\[([\s\S]*?)\]/);
  if (!block) {
    errors.push('sw.js: PRECACHE_ASSETS tidak ditemukan');
  } else {
    for (const m of block[1].matchAll(/'\.\/([^']+)'/g)) {
      if (!existsSync(path.join(root, m[1]))) {
        errors.push(`sw.js precache merujuk aset hilang: ${m[1]}`);
      }
    }
  }
  return errors;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const juz = await loadJuz30();
  const errors = [...validateJuz30(juz), ...(await validateShell())];
  if (errors.length) {
    console.error(`GAGAL: ${errors.length} masalah`);
    for (const e of errors) console.error(' - ' + e);
    process.exit(1);
  }
  console.log(
    `OK: ${juz.surah.length} surah, ${juz.surah.reduce((n, s) => n + s.ayat.length, 0)} ayat, ` +
      `${juz.files.length} file data, aset shell lengkap`,
  );
}
