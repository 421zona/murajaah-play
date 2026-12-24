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
export const KATALOG_FILE = 'data/katalog.json';
export const TOTAL_SURAH = 37;
export const TOTAL_AYAT = 564;
export const TOTAL_QURAN_AYAT = 6236;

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

/** Katalog 114 surah: metadata ringan + penanda juz dan berkas teks. */
export async function loadKatalog(root = ROOT) {
  return JSON.parse(await readFile(path.join(root, KATALOG_FILE), 'utf8'));
}

/** Berkas teks surah 1–77 untuk Jelajah 30 Juz. */
export async function loadFull(root = ROOT) {
  const katalog = await loadKatalog(root);
  const files = [];
  const surah = [];
  for (const entri of katalog.surah) {
    if (!entri.file) continue;
    const raw = await readFile(path.join(root, entri.file), 'utf8');
    const data = JSON.parse(raw);
    files.push({ rel: entri.file, data, entri });
    for (const s of data.surah ?? []) surah.push(s);
  }
  return { katalog, files, surah };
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

/** Validasi katalog 114 surah dan berkas teks 1–77. */
export function validateKatalog(katalog) {
  const errors = [];
  const daftar = katalog?.surah;
  if (!Array.isArray(daftar) || daftar.length !== 114) {
    errors.push(`katalog: jumlah surah ${daftar?.length ?? 0}, seharusnya 114`);
    return errors;
  }
  const nomor = daftar.map((s) => s.nomor).sort((a, b) => a - b);
  if (new Set(nomor).size !== 114 || nomor[0] !== 1 || nomor.at(-1) !== 114) {
    errors.push('katalog: nomor surah harus 1–114 tanpa duplikat');
  }
  const ids = new Set();
  for (const s of daftar) {
    if (!s.id || !s.nama || !s.namaArab || !s.artiNama || !s.golongan) {
      errors.push(`katalog surah ${s.nomor ?? '?'}: metadata tidak lengkap`);
    }
    if (ids.has(s.id)) errors.push(`katalog: id ganda ${s.id}`);
    ids.add(s.id);
    if (!Number.isInteger(s.jumlahAyat) || s.jumlahAyat < 1) {
      errors.push(`katalog ${s.id}: jumlahAyat tidak sah`);
    }
    if (!Array.isArray(s.juz) || s.juz.length === 0) {
      errors.push(`katalog ${s.id}: pemetaan juz kosong`);
    } else {
      let prev = 0;
      for (const r of s.juz) {
        if (!Number.isInteger(r.juz) || r.juz < 1 || r.juz > 30) {
          errors.push(`katalog ${s.id}: nomor juz tidak sah`);
        }
        if (!(Number.isInteger(r.mulai) && Number.isInteger(r.selesai) && r.mulai >= 1 && r.selesai >= r.mulai && r.selesai <= s.jumlahAyat)) {
          errors.push(`katalog ${s.id}: rentang ayat juz tidak sah`);
        }
        if (prev && r.mulai <= prev) errors.push(`katalog ${s.id}: rentang ayat juz tidak berurutan`);
        prev = r.selesai;
      }
      if (prev !== s.jumlahAyat) errors.push(`katalog ${s.id}: rentang juz tidak menutup semua ayat`);
      if (!Number.isFinite(s.audioUkuran) || s.audioUkuran <= 0) {
        errors.push(`katalog ${s.id}: audioUkuran tidak sah`);
      }
    }
  }
  const audio = katalog?.audio;
  const paket = audio?.paketJuz30;
  if (!audio || !paket) {
    errors.push('katalog: metadata audio/paket Juz 30 tidak ada');
  } else {
    const juz30 = daftar.filter((s) => s.nomor >= 78);
    const jumlah = juz30.reduce((n, s) => n + (s.audioUkuran ?? 0), 0);
    const jumlahAyat = juz30.reduce((n, s) => n + (s.jumlahAyat ?? 0), 0);
    if (paket.ukuran !== jumlah) errors.push('katalog: ukuran paket Juz 30 tidak cocok');
    if (paket.jumlahAyat !== jumlahAyat) errors.push('katalog: jumlah ayat paket Juz 30 tidak cocok');
    if (paket.jumlahSurah !== 37) errors.push('katalog: jumlah surah paket Juz 30 harus 37');
  }
  return errors;
}

export function validateFull({ katalog, files, surah }) {
  const errors = validateKatalog(katalog);
  if (surah.length !== 77) errors.push(`teks Jelajah: ${surah.length} surah, seharusnya 77`);
  const totalAyat = surah.reduce((n, s) => n + (Array.isArray(s.ayat) ? s.ayat.length : 0), 0);
  if (totalAyat !== 5672) errors.push(`teks Jelajah: ${totalAyat} ayat, seharusnya 5672`);
  const katalogById = new Map((katalog?.surah ?? []).map((s) => [s.id, s]));
  for (const { rel, data, entri } of files) {
    if (!data.sumberTeks || !data.sumberTerjemahan || !data.sumberUrl || !data.lisensi) {
      errors.push(`${rel}: metadata sumber/lisensi kosong`);
    }
    if (!data.sumberTajwid || !data.lisensiTajwid) errors.push(`${rel}: metadata tajwid kosong`);
    if (!Array.isArray(data.surah) || data.surah.length !== 1) {
      errors.push(`${rel}: harus berisi tepat satu surah`);
      continue;
    }
    const s = data.surah[0];
    const cat = katalogById.get(s.id);
    if (!cat) {
      errors.push(`${rel}: surah ${s.id} tidak ada di katalog`);
      continue;
    }
    if (s.nomor !== entri.nomor || s.nama !== cat.nama || s.namaArab !== cat.namaArab || s.jumlahAyat !== cat.jumlahAyat) {
      errors.push(`${rel}: metadata tidak cocok dengan katalog`);
    }
    if (!Array.isArray(s.ayat) || s.ayat.length !== s.jumlahAyat) {
      errors.push(`${rel}: jumlah ayat tidak cocok`);
      continue;
    }
    s.ayat.forEach((a, i) => {
      if (a.nomor !== i + 1) errors.push(`${rel} ayat ${a.nomor}: urutan salah`);
      if (!a.arab || !a.terjemahan) errors.push(`${rel} ayat ${a.nomor}: teks/terjemahan kosong`);
      if (!Array.isArray(a.potongan) || !a.potongan.length) {
        errors.push(`${rel} ayat ${a.nomor}: potongan kosong`);
        return;
      }
      for (const p of a.potongan) {
        if (!p.arab || !p.arti) errors.push(`${rel} ayat ${a.nomor}: potongan tanpa arab/arti`);
      }
      if (a.potongan.map((p) => p.arab).join(' ').replace(/\s+/g, ' ').trim() !== a.arab.replace(/\s+/g, ' ').trim()) {
        errors.push(`${rel} ayat ${a.nomor}: potongan tidak menyusun teks utuh`);
      }
      if (!Array.isArray(a.tajwid)) {
        errors.push(`${rel} ayat ${a.nomor}: tajwid tidak ada`);
        return;
      }
      let prevEnd = 0;
      for (const t of a.tajwid) {
        if (!TAJWEED_RULES.some((r) => r.class === t.class)) errors.push(`${rel} ayat ${a.nomor}: kelas tajwid ${t.class}`);
        if (!(Number.isInteger(t.start) && Number.isInteger(t.end) && t.start >= 0 && t.start < t.end && t.end <= a.arab.length)) {
          errors.push(`${rel} ayat ${a.nomor}: offset tajwid salah`);
        }
        if (t.start < prevEnd) errors.push(`${rel} ayat ${a.nomor}: tajwid bertumpang`);
        prevEnd = Math.max(prevEnd, t.end);
      }
    });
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
  const lengkap = await loadFull();
  const errors = [
    ...validateJuz30(juz),
    ...validateFull(lengkap),
    ...(await validateShell()),
  ];
  if (errors.length) {
    console.error(`GAGAL: ${errors.length} masalah`);
    for (const e of errors) console.error(' - ' + e);
    process.exit(1);
  }
  console.log(
    `OK: Juz 30 ${juz.surah.length} surah/${juz.surah.reduce((n, s) => n + s.ayat.length, 0)} ayat; ` +
      `Jelajah ${lengkap.surah.length} surah/${lengkap.surah.reduce((n, s) => n + s.ayat.length, 0)} ayat; ` +
      `total ${lengkap.katalog.surah.reduce((n, s) => n + s.jumlahAyat, 0)} ayat; aset shell lengkap`,
  );
}
