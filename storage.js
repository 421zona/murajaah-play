/**
 * storage.js — Modul Penyimpanan Progres Lokal, Ekspor & Impor JSON
 * Menyimpan skor, level selesai, ayat terakhir, status hafalan, dan preferensi
 * secara otomatis ke localStorage tanpa dependensi eksternal.
 */

import { ID_LATAR, LATAR_BAWAAN } from './latar.js';
import { rapikanHariLatihan, tanggalSah } from './murajaah.js';
import { daftarProfil, kunciStateAktif, profilAktif } from './data/profil.js';

// Kunci state profil "utama" (kompatibel dengan pengguna lama).
export const STORAGE_KEY = 'hafalan_juz30_state_v2';
const LEGACY_STORAGE_KEY = 'hafalan_juz30_state_v1';
const EXPORT_SCHEMA_VERSION = '1.1';
export const BACKUP_REMINDER_DAYS = 7;
const DAY_MS = 24 * 60 * 60 * 1000;
export const BACKUP_REMINDER_INTERVAL_MS = BACKUP_REMINDER_DAYS * DAY_MS;

/** Preferensi yang dipasang oleh tiap pilihan "Mode Anak". */
export const PRESET_ANAK = {
  dampingi: { modeLengkap: false, arabicFont: 'jelas', arabicSize: 'lg', tajwidColors: false },
  mandiri: { modeLengkap: true, arabicFont: 'mushaf', arabicSize: 'md', tajwidColors: true },
};

/** State instalasi baru: preset Dampingi. */
export function createDefaultPersistedState() {
  return {
    activeSurahId: 'an-nas',
    activeAyahIndex: 0,
    ayatTerakhir: {
      surahId: 'an-nas',
      nomor: 1,
      index: 0,
    },
    mode: 'susun', // 'susun' | 'baca' | 'potongan' | 'uji'
    showTranslation: true,
    presetAnak: 'dampingi', // 'dampingi' | 'mandiri'
    // arabicSize 'sm' | 'md' | 'lg', arabicFont 'mushaf' | 'jelas', tajwidColors,
    // dan modeLengkap (tampilkan juga latihan Sembunyi & Uji)
    ...PRESET_ANAK.dampingi,
    theme: 'light', // 'light' | 'dark'
    latar: LATAR_BAWAAN, // latar halaman yang dipakai
    latarTerbuka: [LATAR_BAWAAN], // latar yang sudah terbuka karena progres
    soundMuted: false,
    audioUlang: 1, // 1 | 3 | 5 | 10 | 0 (0 = Terus) — pengulangan ayat setelah ketukan Dengar
    surahSort: 'ramah-anak', // 'mushaf' | 'ramah-anak'
    periksaSusun: false, // MP-12: periksa jawaban Susun setelah semua kata dipilih (hanya preset Mandiri)
    skor: 0,
    levelSelesai: [], // Array ID unik level selesai, mis. ["an-naba:1", "an-naba:2"]
    salahHariIni: {}, // { "surahId:nomor": { tanggal: 'YYYY-MM-DD', jumlah: n } } — kesalahan Susun hari ini
    susunTertunda: {}, // { "surahId:nomor": { placedCount, lives, kesalahan, wrongArab } } — Susun yang belum selesai
    progress: {}, // { [surahId]: { [ayahNomor]: { status: 'belum'|'ulang'|'hafal', repeats: number } } }
    hariLatihan: [], // Tanggal lokal 'YYYY-MM-DD' saat ada ayat ditandai hafal/ulang (unik, urut naik, 60 terakhir)
    surahDiunduh: [], // ID surah 1–77 yang teksnya sudah pernah diunduh/dibuka dari Jelajah
    terakhirEkspor: null, // ISO timestamp cadangan terakhir
    pengingatCadanganDitutup: null, // ISO timestamp pengingat ditutup
    pengenalanSelesai: false, // Panduan awal hanya tampil otomatis sekali
  };
}

/**
 * Mengubah nilai tanggal yang valid menjadi timestamp milidetik, atau null.
 */
function toTimestamp(value) {
  if (value instanceof Date) {
    const time = value.getTime();
    return Number.isFinite(time) ? time : null;
  }
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && value.trim()) {
    const time = Date.parse(value);
    return Number.isFinite(time) ? time : null;
  }
  return null;
}

function toIsoTimestamp(value) {
  const time = toTimestamp(value);
  return time === null ? null : new Date(time).toISOString();
}

/**
 * Normalisasi dan validasi struktur data state agar selalu aman dipakai.
 */
function sanitizeState(raw) {
  const base = createDefaultPersistedState();
  if (!raw || typeof raw !== 'object') return base;

  const validModes = new Set(['susun', 'baca', 'potongan', 'uji']);
  const validSizes = new Set(['sm', 'md', 'lg']);
  const validFonts = new Set(['mushaf', 'jelas']);
  const validThemes = new Set(['light', 'dark']);
  const validStatuses = new Set(['belum', 'ulang', 'hafal']);

  // State yang sudah ada tanpa preset (versi lama) dianggap Mandiri; huruf, ukuran, dan tajwidnya tetap.
  const presetAnak = raw.presetAnak === 'dampingi' ? 'dampingi' : 'mandiri';
  const dampingi = presetAnak === 'dampingi';
  const bawaan = PRESET_ANAK[presetAnak];
  const mode = validModes.has(raw.mode) ? raw.mode : base.mode;

  const activeSurahId =
    typeof raw.activeSurahId === 'string' && raw.activeSurahId.trim()
      ? raw.activeSurahId.trim()
      : typeof raw.ayatTerakhir?.surahId === 'string' && raw.ayatTerakhir.surahId.trim()
      ? raw.ayatTerakhir.surahId.trim()
      : base.activeSurahId;

  const activeAyahIndex =
    Number.isInteger(raw.activeAyahIndex) && raw.activeAyahIndex >= 0
      ? raw.activeAyahIndex
      : Number.isInteger(raw.ayatTerakhir?.index) && raw.ayatTerakhir.index >= 0
      ? raw.ayatTerakhir.index
      : 0;

  const ayatNomor =
    Number.isInteger(raw.ayatTerakhir?.nomor) && raw.ayatTerakhir.nomor >= 1
      ? raw.ayatTerakhir.nomor
      : activeAyahIndex + 1;

  const skor =
    Number.isFinite(Number(raw.skor)) && Number(raw.skor) >= 0
      ? Math.floor(Number(raw.skor))
      : 0;

  const levelSet = new Set();
  if (Array.isArray(raw.levelSelesai)) {
    for (const item of raw.levelSelesai) {
      if (typeof item === 'string' && /^[a-z0-9-]+:\d+$/i.test(item.trim())) {
        levelSet.add(item.trim());
      }
    }
  }

  const entriSalah = [];
  if (raw.salahHariIni && typeof raw.salahHariIni === 'object') {
    for (const [kunci, nilai] of Object.entries(raw.salahHariIni)) {
      const bersih = kunci.trim();
      if (!/^[a-z0-9-]+:\d+$/i.test(bersih)) continue;
      if (!nilai || typeof nilai !== 'object') continue;
      const tanggal =
        typeof nilai.tanggal === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(nilai.tanggal)
          ? nilai.tanggal
          : null;
      const jumlah =
        Number.isFinite(Number(nilai.jumlah)) && Number(nilai.jumlah) >= 1
          ? Math.floor(Number(nilai.jumlah))
          : 0;
      if (tanggal && jumlah > 0) entriSalah.push([bersih, { tanggal, jumlah }]);
    }
  }

  const entriTertunda = [];
  if (raw.susunTertunda && typeof raw.susunTertunda === 'object') {
    for (const [kunci, nilai] of Object.entries(raw.susunTertunda)) {
      const bersih = kunci.trim();
      if (!/^[a-z0-9-]+:\d+$/i.test(bersih)) continue;
      if (!nilai || typeof nilai !== 'object') continue;
      const ke = (v, min, max) =>
        Number.isInteger(v) && v >= min && v <= max ? v : null;
      const placedCount = ke(nilai.placedCount, 0, 500);
      const lives = ke(nilai.lives, 0, 3);
      const kesalahan = ke(nilai.kesalahan, 0, 100000);
      if (placedCount === null || lives === null) continue;
      const wrongArab =
        typeof nilai.wrongArab === 'string' && nilai.wrongArab.trim().length > 0
          ? nilai.wrongArab.trim().slice(0, 200)
          : null;
      // MP-12: susunan mode "periksa" disimpan sebagai teks kata yang terpasang.
      const periksa = nilai.periksa === true;
      let placedArab = null;
      if (periksa) {
        if (!Array.isArray(nilai.placedArab)) continue;
        placedArab = nilai.placedArab
          .filter((t) => typeof t === 'string' && t.trim().length > 0)
          .map((t) => t.trim().slice(0, 200))
          .slice(0, 60);
        if (placedArab.length === 0) continue;
      }
      const berarti = placedCount > 0 || lives < 3 || kesalahan > 0 || wrongArab;
      if (!berarti) continue;
      entriTertunda.push([
        bersih,
        {
          placedCount,
          lives,
          kesalahan: kesalahan ?? 0,
          wrongArab,
          ...(periksa ? { periksa: true, placedArab } : {}),
        },
      ]);
    }
  }

  const cleanProgress = Object.create(null);
  const unsafeKeys = new Set(['__proto__', 'constructor', 'prototype']);
  const sourceProgress =
    raw.progress && typeof raw.progress === 'object'
      ? raw.progress
      : raw.progres && typeof raw.progres === 'object'
      ? raw.progres
      : {};

  for (const [surahId, ayatMap] of Object.entries(sourceProgress)) {
    if (
      unsafeKeys.has(surahId) ||
      !/^[a-z0-9-]+$/i.test(surahId) ||
      !ayatMap ||
      typeof ayatMap !== 'object'
    ) {
      continue;
    }
    const cleanSurahMap = Object.create(null);
    for (const [ayahKey, entry] of Object.entries(ayatMap)) {
      if (
        unsafeKeys.has(ayahKey) ||
        !/^\d+$/.test(ayahKey) ||
        !entry ||
        typeof entry !== 'object'
      ) {
        continue;
      }
      const status = validStatuses.has(entry.status) ? entry.status : 'belum';
      const repeats =
        Number.isFinite(Number(entry.repeats)) && Number(entry.repeats) >= 0
          ? Math.floor(Number(entry.repeats))
          : 0;
      const clean = { status, repeats };
      if (Number.isInteger(entry.tingkat) && entry.tingkat >= 0 && entry.tingkat <= 4) {
        clean.tingkat = entry.tingkat;
      }
      if (typeof entry.terakhir === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(entry.terakhir)) {
        clean.terakhir = entry.terakhir;
      }
      cleanSurahMap[String(ayahKey)] = clean;
    }
    cleanProgress[surahId] = { ...cleanSurahMap };
  }
  const safeProgress = { ...cleanProgress };

  // Hari latihan: gabungkan field baru dengan tanggal "terakhir" dari progress
  // supaya bintang yang sudah menyala tidak hilang setelah pembaruan.
  const hariLatihanSet = new Set(
    Array.isArray(raw.hariLatihan) ? rapikanHariLatihan(raw.hariLatihan, 400) : []
  );
  for (const peta of Object.values(safeProgress)) {
    for (const entri of Object.values(peta)) {
      if (entri && typeof entri.terakhir === 'string' && tanggalSah(entri.terakhir)) {
        hariLatihanSet.add(entri.terakhir);
      }
    }
  }
  const hariLatihan = Array.from(hariLatihanSet).sort().slice(-60);

  const latarValid = new Set(ID_LATAR);
  const latarTerbukaSet = new Set([LATAR_BAWAAN]);
  if (Array.isArray(raw.latarTerbuka)) {
    for (const item of raw.latarTerbuka) {
      if (typeof item === 'string' && latarValid.has(item)) latarTerbukaSet.add(item);
    }
  }
  const latarTerbuka = Array.from(latarTerbukaSet);
  const latar =
    typeof raw.latar === 'string' && latarTerbukaSet.has(raw.latar) ? raw.latar : LATAR_BAWAAN;

  const surahDiunduhSet = new Set();
  if (Array.isArray(raw.surahDiunduh)) {
    for (const item of raw.surahDiunduh) {
      if (typeof item === 'string' && /^[a-z0-9-]+$/i.test(item.trim())) {
        surahDiunduhSet.add(item.trim());
      }
    }
  }

  return {
    activeSurahId,
    activeAyahIndex,
    ayatTerakhir: {
      surahId: activeSurahId,
      nomor: ayatNomor,
      index: activeAyahIndex,
    },
    presetAnak,
    // Dampingi hanya punya latihan Susun dan Baca.
    mode: dampingi && (mode === 'potongan' || mode === 'uji') ? 'susun' : mode,
    showTranslation:
      typeof raw.showTranslation === 'boolean'
        ? raw.showTranslation
        : base.showTranslation,
    arabicSize: validSizes.has(raw.arabicSize) ? raw.arabicSize : bawaan.arabicSize,
    arabicFont: validFonts.has(raw.arabicFont) ? raw.arabicFont : bawaan.arabicFont,
    // Selalu mengikuti preset agar tombol Mode Anak sesuai dengan latihan yang tampil.
    modeLengkap: bawaan.modeLengkap,
    tajwidColors:
      typeof raw.tajwidColors === 'boolean' ? raw.tajwidColors : bawaan.tajwidColors,
    theme: validThemes.has(raw.theme) ? raw.theme : base.theme,
    latar,
    latarTerbuka,
    soundMuted:
      typeof raw.soundMuted === 'boolean' ? raw.soundMuted : base.soundMuted,
    audioUlang: [1, 3, 5, 10, 0].includes(raw.audioUlang) ? raw.audioUlang : base.audioUlang,
    surahSort:
      raw.surahSort === 'mushaf' || raw.surahSort === 'ramah-anak'
        ? raw.surahSort
        : base.surahSort,
    // MP-12: hanya preset Mandiri yang punya mode ini; Dampingi selalu mati.
    periksaSusun: presetAnak === 'mandiri' && raw.periksaSusun === true,
    skor,
    levelSelesai: Array.from(levelSet),
    salahHariIni: Object.fromEntries(entriSalah),
    susunTertunda: Object.fromEntries(entriTertunda),
    progress: safeProgress,
    hariLatihan,
    surahDiunduh: Array.from(surahDiunduhSet),
    terakhirEkspor: toIsoTimestamp(raw.terakhirEkspor),
    pengingatCadanganDitutup: toIsoTimestamp(raw.pengingatCadanganDitutup),
    pengenalanSelesai: raw.pengenalanSelesai === true,
  };
}

/**
 * Membaca state tersimpan dari localStorage (dengan migrasi otomatis dari v1).
 */
export function loadProgressState() {
  try {
    const kunci = kunciStateAktif();
    const rawV2 = window.localStorage.getItem(kunci);
    if (rawV2) {
      return sanitizeState(JSON.parse(rawV2));
    }

    // Migrasi v1 hanya berlaku untuk profil "utama" yang memakai kunci lama.
    if (kunci === STORAGE_KEY) {
      const rawV1 = window.localStorage.getItem(LEGACY_STORAGE_KEY);
      if (rawV1) {
        const migrated = sanitizeState(JSON.parse(rawV1));
        saveProgressState(migrated);
        return migrated;
      }
    }

    return createDefaultPersistedState();
  } catch {
    return createDefaultPersistedState();
  }
}

/**
 * Menyimpan skor, level selesai, ayat terakhir, dan preferensi ke localStorage.
 */
export function saveProgressState(state) {
  try {
    const snapshot = sanitizeState({
      activeSurahId: state.activeSurahId,
      activeAyahIndex: state.activeAyahIndex,
      ayatTerakhir: state.ayatTerakhir,
      presetAnak: state.presetAnak,
      mode: state.mode,
      showTranslation: state.showTranslation,
      arabicSize: state.arabicSize,
      arabicFont: state.arabicFont,
      modeLengkap: state.modeLengkap,
      tajwidColors: state.tajwidColors,
      theme: state.theme,
      latar: state.latar,
      latarTerbuka: state.latarTerbuka,
      soundMuted: state.soundMuted,
      audioUlang: state.audioUlang,
      surahSort: state.surahSort,
      periksaSusun: state.periksaSusun,
      skor: state.skor,
      levelSelesai: state.levelSelesai,
      salahHariIni: state.salahHariIni,
      susunTertunda: state.susunTertunda,
      progress: state.progress,
      hariLatihan: state.hariLatihan,
      surahDiunduh: state.surahDiunduh,
      terakhirEkspor: state.terakhirEkspor,
      pengingatCadanganDitutup: state.pengingatCadanganDitutup,
      pengenalanSelesai: state.pengenalanSelesai,
    });
    window.localStorage.setItem(kunciStateAktif(), JSON.stringify(snapshot));
    return true;
  } catch {
    return false;
  }
}

/**
 * Membuat ID unik level berdasarkan surah dan nomor ayat.
 */
export function makeLevelKey(surahId, ayahNomor) {
  return `${surahId}:${ayahNomor}`;
}

/**
 * Akhiran nama berkas cadangan yang memuat nama profil aktif.
 * Pengguna lama (satu profil bernama "Utama") tetap memakai nama berkas lama;
 * begitu ada anak lain atau nama profil diganti, namanya ikut ke nama berkas.
 */
export function akhiranNamaProfil() {
  let daftar = [];
  let aktif = null;
  try {
    daftar = daftarProfil();
    aktif = profilAktif();
  } catch {
    return '';
  }
  if (!aktif) return '';
  if (daftar.length <= 1 && aktif.nama === 'Utama') return '';
  const slug = String(aktif.nama)
    .normalize('NFKD')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 20);
  return slug ? `-${slug}` : '';
}

/**
 * Mengekspor progres hafalan ke file JSON yang dapat disimpan pengguna.
 */
export function exportProgressToFile(state) {
  const exportedAt = new Date().toISOString();
  const clean = sanitizeState(state);
  const payload = {
    aplikasi: "Murajaah-play",
    versi: EXPORT_SCHEMA_VERSION,
    dieksportPada: exportedAt,
    skor: clean.skor,
    levelSelesai: clean.levelSelesai,
    salahHariIni: clean.salahHariIni,
    susunTertunda: clean.susunTertunda,
    ayatTerakhir: clean.ayatTerakhir,
    progres: clean.progress,
    hariLatihan: clean.hariLatihan,
    surahDiunduh: clean.surahDiunduh,
    preferensi: {
      presetAnak: clean.presetAnak,
      mode: clean.mode,
      showTranslation: clean.showTranslation,
      arabicSize: clean.arabicSize,
      arabicFont: clean.arabicFont,
      modeLengkap: clean.modeLengkap,
      tajwidColors: clean.tajwidColors,
      theme: clean.theme,
      latar: clean.latar,
      latarTerbuka: clean.latarTerbuka,
      soundMuted: clean.soundMuted,
      surahSort: clean.surahSort,
      periksaSusun: clean.periksaSusun,
    },
  };

  const jsonString = JSON.stringify(payload, null, 2);
  const blob = new Blob([jsonString], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);

  const today = exportedAt.slice(0, 10);
  const filename = `hafalan-juz30-progres${akhiranNamaProfil()}-${today}.json`;

  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.rel = 'noopener';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);

  state.terakhirEkspor = exportedAt;
  state.pengingatCadanganDitutup = null;

  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  return filename;
}

/**
 * Menentukan apakah state punya progres hafalan yang perlu dicadangkan.
 * Status 'ulang' ikut dihitung karena itu tanda ayat sudah pernah ditandai.
 */
export function hasMemorizationProgress(state) {
  if (!state || typeof state !== 'object') return false;
  if (Array.isArray(state.levelSelesai) && state.levelSelesai.length > 0) {
    return true;
  }
  if (!state.progress || typeof state.progress !== 'object') return false;
  return Object.values(state.progress).some((ayatMap) => {
    if (!ayatMap || typeof ayatMap !== 'object') return false;
    return Object.values(ayatMap).some(
      (entry) =>
        entry && (entry.status === 'hafal' || entry.status === 'ulang')
    );
  });
}

/**
 * Tampilkan pengingat bila ada progres dan sudah 7 hari sejak ekspor terakhir
 * (atau belum pernah ekspor). Pengingat yang ditutup disembunyikan 7 hari.
 */
export function shouldShowBackupReminder(state, now = new Date()) {
  if (!hasMemorizationProgress(state)) return false;
  const nowMs = toTimestamp(now) ?? Date.now();
  const lastExportMs = toTimestamp(state.terakhirEkspor);
  if (
    lastExportMs !== null &&
    nowMs - lastExportMs < BACKUP_REMINDER_INTERVAL_MS
  ) {
    return false;
  }
  const dismissedMs = toTimestamp(state.pengingatCadanganDitutup);
  if (
    dismissedMs !== null &&
    nowMs - dismissedMs < BACKUP_REMINDER_INTERVAL_MS
  ) {
    return false;
  }
  return true;
}

/**
 * Menyembunyikan pengingat selama 7 hari tanpa menghapus progres.
 */
export function dismissBackupReminder(state, now = new Date()) {
  const nowMs = toTimestamp(now) ?? Date.now();
  state.pengingatCadanganDitutup = new Date(nowMs).toISOString();
  return state.pengingatCadanganDitutup;
}

/**
 * Memvalidasi dan mengurai isi file JSON impor menjadi state aplikasi yang bersih.
 * @param {string} jsonText
 */
export function parseImportedProgress(jsonText) {
  if (typeof jsonText !== 'string' || jsonText.length > 2 * 1024 * 1024) {
    throw new Error('Ukuran berkas JSON terlalu besar atau tidak valid.');
  }

  let parsed;
  try {
    parsed = JSON.parse(jsonText);
  } catch {
    throw new Error('Berkas bukan format JSON yang valid.');
  }

  if (!parsed || typeof parsed !== 'object') {
    throw new Error('Isi berkas JSON tidak dikenali.');
  }

  const hasKnownKey =
    'skor' in parsed ||
    'levelSelesai' in parsed ||
    'ayatTerakhir' in parsed ||
    'progres' in parsed ||
    'progress' in parsed;

  if (!hasKnownKey) {
    throw new Error(
      'Berkas JSON tidak memuat data progres Murajaah-play yang valid.'
    );
  }

  const prefs =
    parsed.preferensi && typeof parsed.preferensi === 'object'
      ? parsed.preferensi
      : {};

  return sanitizeState({
    activeSurahId: parsed.ayatTerakhir?.surahId ?? parsed.activeSurahId,
    activeAyahIndex: parsed.ayatTerakhir?.index ?? parsed.activeAyahIndex,
    ayatTerakhir: parsed.ayatTerakhir,
    skor: parsed.skor,
    levelSelesai: parsed.levelSelesai,
    salahHariIni: parsed.salahHariIni ?? prefs.salahHariIni,
    susunTertunda: parsed.susunTertunda ?? prefs.susunTertunda,
    progress: parsed.progres ?? parsed.progress,
    hariLatihan: parsed.hariLatihan ?? prefs.hariLatihan,
    surahDiunduh: parsed.surahDiunduh ?? prefs.surahDiunduh,
    presetAnak: prefs.presetAnak ?? parsed.presetAnak,
    mode: prefs.mode ?? parsed.mode,
    showTranslation: prefs.showTranslation ?? parsed.showTranslation,
    arabicSize: prefs.arabicSize ?? parsed.arabicSize,
    arabicFont: prefs.arabicFont ?? parsed.arabicFont,
    tajwidColors: prefs.tajwidColors ?? parsed.tajwidColors,
    modeLengkap: prefs.modeLengkap ?? parsed.modeLengkap,
    theme: prefs.theme ?? parsed.theme,
    latar: prefs.latar ?? parsed.latar,
    latarTerbuka: prefs.latarTerbuka ?? parsed.latarTerbuka,
    soundMuted: prefs.soundMuted ?? parsed.soundMuted,
    surahSort: prefs.surahSort ?? parsed.surahSort,
    periksaSusun: prefs.periksaSusun ?? parsed.periksaSusun,
  });
}
