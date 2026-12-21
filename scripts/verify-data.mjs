/**
 * Verifikasi integritas data Juz 30 dan aset aplikasi.
 * Jalankan: node scripts/verify-data.mjs
 */
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { TAJWEED_RULES } from '../tajwid.js';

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
        const joined = a.potongan.map((p) => p.arab).join(' ').replace(/\s+/g, ' ').trim();
        const full = a.arab.replace(/\s+/g, ' ').trim();
        if (joined !== full) {
          errors.push(`${label} ayat ${a.nomor}: potongan tidak menyusun teks arab utuh`);
        }
      }
      if (!Array.isArray(a.tajwid)) {
        errors.push(`${label} ayat ${a.nomor}: anotasi tajwid tidak ada`);
      } else {
        let prevEnd = -1;
        for (const t of a.tajwid) {
          if (!TAJWEED_RULES.some((rule) => rule.class === t.class)) {
            errors.push(`${label} ayat ${a.nomor}: kelas tajwid tak dikenal ${t.class}`);
          }
          if (!(Number.isInteger(t.start) && Number.isInteger(t.end) && t.start >= 0 && t.start < t.end && t.end <= a.arab.length)) {
            errors.push(`${label} ayat ${a.nomor}: offset tajwid di luar teks`);
          }
          if (t.start < prevEnd) errors.push(`${label} ayat ${a.nomor}: anotasi tajwid bertumpang`);
          prevEnd = Math.max(prevEnd, t.end);
        }
      }
    });
  }
  if (totalAyat !== TOTAL_AYAT) {
    errors.push(`total ayat ${totalAyat}, seharusnya ${TOTAL_AYAT}`);
  }
  for (const { rel, data } of files) {
    if (!data.sumberTeks) errors.push(`${rel}: sumberTeks kosong`);
    if (!data.sumberTerjemahan) errors.push(`${rel}: sumberTerjemahan kosong`);
    if (!data.sumberUrl) errors.push(`${rel}: sumberUrl kosong`);
    if (!data.lisensi) errors.push(`${rel}: lisensi kosong`);
    if (!data.sumberTajwid) errors.push(`${rel}: sumberTajwid kosong`);
    if (!data.lisensiTajwid) errors.push(`${rel}: lisensiTajwid kosong`);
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
