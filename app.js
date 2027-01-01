/**
 * Murajaah-play — Aplikasi PWA Statis (Vanilla JS Murni)
 * Arsitektur modular ringan:
 * - storage.js     : Persistensi skor, level selesai, ayat terakhir, serta ekspor/impor JSON.
 * - DatasetLoader  : Memuat dan memvalidasi dataset JSON surah Juz 30.
 * - SusunAyatGame  : Gameplay menyusun baris ayat dari opsi kata acak dengan indikator nyawa.
 * - Renderer       : Memperbarui antarmuka DOM tanpa framework eksternal.
 * - PWAController  : Registrasi Service Worker, tombol pemasangan, dan indikator offline.
 */

import {
  PRESET_ANAK,
  dismissBackupReminder,
  exportProgressToFile,
  loadProgressState,
  makeLevelKey,
  parseImportedProgress,
  saveProgressState,
  shouldShowBackupReminder,
} from './storage.js';
import { SFX } from './sfx.js';
import { kirimMasukan, periksaIsian } from './data/masukan.js';
import { BATAS_REKAM_DETIK, buatWav, durasiPotongan } from './data/rekaman.js';
import {
  ID_UTAMA,
  MAKS_PROFIL,
  daftarProfil,
  gantiNama as ubahNamaProfil,
  hapusProfilDenganData,
  pilihProfil,
  profilAktif,
  tambahProfil,
} from './data/profil.js';
import {
  PENGINGAT_JAM_BAWAAN,
  buatPengingatIcs,
  jamPengingatSah,
  kirimBerkasKalender,
} from './data/pengingat.js';
import { gulirKeAyatAktif, renderIsiHalaman, terbangkanAyat } from './halaman.js';
import { indexLanjut, jumlahTertulis, renderRak } from './rak.js';
import {
  BATAS_SESI,
  antreanHariIni,
  bintangCapaian,
  catatSalahSusun,
  hapusSalahSusun,
  hariBeruntun,
  hariIni,
  jadwalkan,
  mingguan,
  salahSusunHariIni,
  statusSetelahSusun,
  tambahHariLatihan,
} from './murajaah.js';
import {
  DAFTAR_LATAR,
  LATAR_BAWAAN,
  hitungKemajuan,
  memenuhiSyarat,
  sisaSyarat,
  satuanSyarat,
} from './latar.js';
import {
  TAJWEED_RULES,
  HIGHLIGHT_SUPPORTED,
  clippedRuns,
  dominantClass,
  indexChunkOffsets,
} from './tajwid.js';
import {
  AUDIO_CACHE,
  AUDIO_MARKER_PAKET,
  AUDIO_QARI,
  formatDurasi,
  formatMB,
  perkiraanDetik,
  urlAudio,
  urlAudioRemote,
  urlPenandaSurah,
} from './audio.js';

const DATASET_URLS = [
  './data/juz30-sample.json',
  './data/juz30-tengah.json',
  './data/juz30-ramah-anak.json',
];
const KATALOG_URL = './data/katalog.json';
const MAX_LIVES = 3;
const BUKU_AWAL_DAMPINGI = 6;
const POINTS_PER_WORD = 10;
const BONUS_PERFECT = 25;
const BONUS_STANDARD = 15;

// Panduan awal: hanya tampil otomatis sekali. Isi dibaca ulang lewat Pengaturan → Cara pakai.
const PENGENALAN_SLIDES = [
  {
    jenis: 'pilihan',
    ikon: null,
    judul: 'Untuk siapa?',
    teks: 'Pilih sekali saja. Bisa diubah kapan pun di Pengaturan.',
  },
  {
    jenis: 'preset',
    ikon: 'mode',
    pilihan: {
      dampingi: {
        judul: 'Dengar, tirukan, lalu susun',
        teks: 'Tekan Dengar, minta anak menirukan, lalu susun ayatnya bersama.',
      },
      mandiri: {
        judul: 'Dengar, susun, lalu uji',
        teks: 'Ayat yang sudah hafal akan diingatkan lagi saat waktunya mengulang.',
      },
    },
  },
  {
    jenis: 'akhir',
    ikon: 'bintang',
    judul: 'Progres tersimpan di perangkat ini',
    teks: 'Tanpa akun. Simpan cadangan di Pengaturan bila ingin pindah perangkat.',
  },
];
const PENGENALAN_IKON = {
  buku: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 6.5C10 5 7 4.5 3 5v13c4-.5 7 0 9 1.5 2-1.5 5-2 9-1.5V5c-4-.5-7 0-9 1.5z"/><path d="M12 6.5v13"/></svg>',
  mode: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="8" height="7" rx="1.5"/><rect x="13" y="4" width="8" height="7" rx="1.5"/><rect x="3" y="13" width="18" height="7" rx="1.5"/></svg>',
  bintang: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg>',
};

/* ============================================================================
   1. Utilitas Dasar
   ============================================================================ */

const ARABIC_DIGITS = ['٠', '١', '٢', '٣', '٤', '٥', '٦', '٧', '٨', '٩'];

function toArabicNumeral(num) {
  return String(num)
    .split('')
    .map((ch) => ARABIC_DIGITS[Number(ch)] ?? ch)
    .join('');
}

function shuffleArray(items) {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

/* Fokus modal: simpan asal fokus, kurung Tab di dalam dialog, lalu pulihkan. */
const FOCUSABLE_SELECTOR =
  'button:not([disabled]), a[href], input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';
let fokusSebelumModal = null;
let langkahPengenalan = 0;

function modalAktif() {
  if (dom.audioModal && !dom.audioModal.hidden) {
    return dom.audioModal;
  }
  if (dom.jelajahModal && !dom.jelajahModal.hidden) {
    return dom.jelajahModal;
  }
  if (dom.pengenalanModal && !dom.pengenalanModal.hidden) {
    return dom.pengenalanModal;
  }
  if (dom.celebrationModal && !dom.celebrationModal.hidden) {
    return dom.celebrationModal;
  }
  if (dom.iosInstallModal && !dom.iosInstallModal.hidden) {
    return dom.iosInstallModal;
  }
  return null;
}

function simpanFokusModal() {
  const aktif = document.activeElement;
  fokusSebelumModal =
    aktif instanceof HTMLElement && aktif !== document.body ? aktif : null;
}

function pulihkanFokusModal() {
  const asal = fokusSebelumModal;
  fokusSebelumModal = null;
  const pilihFallback = () => {
    const keRak = document.querySelector('.topbar [data-view="rak"]');
    const pilihan =
      document.body.dataset.view === 'rak'
        ? [dom.btnLanjut, dom.rakBuku, dom.btnMuteToggle]
        : [keRak, dom.btnMarkHafal, dom.btnMarkUlang, dom.btnNextAyah, dom.btnMuteToggle];
    return (
      pilihan.find(
        (el) =>
          el &&
          !el.disabled &&
          !el.hidden &&
          el.getClientRects().length > 0
      ) || null
    );
  };
  // Tunggu agar perubahan tampilan dan pemindahan fokus bawaan browser selesai.
  setTimeout(() => {
    if (modalAktif()) return;
    const tujuan =
      asal &&
      asal !== document.body &&
      asal.matches(FOCUSABLE_SELECTOR) &&
      !asal.disabled &&
      asal.getClientRects().length > 0
        ? asal
        : pilihFallback();
    tujuan?.focus({ preventScroll: true });
  }, 120);
}

function jebakFokusModal(event) {
  if (event.key !== 'Tab') return false;
  const modal = modalAktif();
  if (!modal) return false;
  const fokusable = [...modal.querySelectorAll(FOCUSABLE_SELECTOR)].filter(
    (el) => !el.hidden && el.getClientRects().length > 0
  );
  if (!fokusable.length) {
    event.preventDefault();
    return true;
  }
  const pertama = fokusable[0];
  const terakhir = fokusable[fokusable.length - 1];
  const aktif = document.activeElement;
  if (!modal.contains(aktif)) {
    event.preventDefault();
    (event.shiftKey ? terakhir : pertama).focus();
    return true;
  }
  if (event.shiftKey && aktif === pertama) {
    event.preventDefault();
    terakhir.focus();
    return true;
  }
  if (!event.shiftKey && aktif === terakhir) {
    event.preventDefault();
    pertama.focus();
    return true;
  }
  return false;
}

/* ============================================================================
   2. Modul Loader Dataset JSON
   ============================================================================ */

const DatasetLoader = (() => {
  const memoryCache = new Map();

  function validateDataset(payload) {
    if (!payload || typeof payload !== 'object' || !Array.isArray(payload.surah)) {
      throw new Error('Format dataset tidak valid: properti "surah" tidak ditemukan.');
    }
    if (payload.surah.length === 0) {
      throw new Error('Dataset tidak memiliki data surah.');
    }

    for (const surah of payload.surah) {
      if (!surah.id || !surah.nama || !Array.isArray(surah.ayat) || surah.ayat.length === 0) {
        throw new Error(`Struktur surah "${surah?.nama || 'tanpa nama'}" tidak lengkap.`);
      }
      for (const ayat of surah.ayat) {
        if (typeof ayat.nomor !== 'number' || !ayat.arab || !Array.isArray(ayat.potongan)) {
          throw new Error(`Struktur ayat ke-${ayat?.nomor ?? '?'} pada ${surah.nama} tidak lengkap.`);
        }
      }
    }
    return payload;
  }

  async function loadSingle(url, options = {}) {
    if (!options.forceRefresh && memoryCache.has(url)) {
      return memoryCache.get(url);
    }

    const response = await fetch(url, {
      headers: { Accept: 'application/json' },
    });

    if (!response.ok) {
      throw new Error(`Gagal memuat dataset ${url} (HTTP ${response.status}).`);
    }

    const json = await response.json();
    const validated = validateDataset(json);
    memoryCache.set(url, validated);
    return validated;
  }

  async function loadAll(options = {}) {
    const payloads = await Promise.all(
      DATASET_URLS.map((url) => loadSingle(url, options))
    );

    const byId = new Map();
    for (const payload of payloads) {
      for (const surah of payload.surah) {
        byId.set(surah.id, surah);
      }
    }

    const mergedSurah = Array.from(byId.values()).sort(
      (a, b) => a.nomor - b.nomor
    );

    for (const surah of mergedSurah) {
      for (const ayah of surah.ayat) {
        indexChunkOffsets(ayah);
      }
    }

    return {
      juz: 30,
      surah: mergedSurah,
      byId,
    };
  }

  async function loadCatalog(options = {}) {
    if (!options.forceRefresh && memoryCache.has(KATALOG_URL)) {
      return memoryCache.get(KATALOG_URL);
    }
    const response = await fetch(KATALOG_URL, { headers: { Accept: 'application/json' } });
    if (!response.ok) {
      throw new Error(`Gagal memuat katalog surah (HTTP ${response.status}).`);
    }
    const json = await response.json();
    if (!json || !Array.isArray(json.surah) || json.surah.length !== 114) {
      throw new Error('Format katalog surah tidak valid.');
    }
    memoryCache.set(KATALOG_URL, json);
    return json;
  }

  async function loadSurahFile(url, options = {}) {
    const payload = await loadSingle(url, options);
    const surah = payload.surah?.[0];
    if (!surah) {
      throw new Error(`Berkas ${url} tidak memuat data surah.`);
    }
    for (const ayat of surah.ayat) indexChunkOffsets(ayat);
    return surah;
  }

  return { loadAll, loadCatalog, loadSurahFile };
})();

/* ============================================================================
   3. Inisialisasi State Aplikasi (Sinkron Otomatis dengan storage.js)
   ============================================================================ */

const persisted = loadProgressState();

const AppState = {
  dataset: null,
  katalog: null,
  luar: new Map(), // surah 1–77 yang sudah diunduh saat dibuka dari Jelajah 30 Juz
  activeSurahId: persisted.activeSurahId,
  activeAyahIndex: persisted.activeAyahIndex,
  ayatTerakhir: persisted.ayatTerakhir,
  mode: persisted.mode, // 'susun' | 'baca' | 'potongan' | 'uji'
  filter: 'semua', // 'semua' | 'belum' | 'ulang' | 'hafal'
  activeView: 'rak', // 'rak' (Beranda) | 'latihan' | 'daftar'
  juzAktif: null, // Juz yang daftarnya sedang terbuka di Beranda; null = tertutup
  jelajahJuz: 1,
  showTranslation: persisted.showTranslation,
  arabicSize: persisted.arabicSize,
  arabicFont: persisted.arabicFont,
  tajwidColors: persisted.tajwidColors,
  presetAnak: persisted.presetAnak, // 'dampingi' | 'mandiri'
  modeLengkap: persisted.modeLengkap,
  // MP-12: periksa jawaban Susun setelah semua kata dipilih (hanya preset Mandiri)
  periksaSusun: persisted.periksaSusun === true,
  theme: persisted.theme,
  latar: persisted.latar || LATAR_BAWAAN,
  latarTerbuka: Array.isArray(persisted.latarTerbuka)
    ? [...persisted.latarTerbuka]
    : [LATAR_BAWAAN],
  soundMuted: persisted.soundMuted,
  audioUlang: persisted.audioUlang, // 1 | 3 | 5 | 10 | 0 (Terus)
  surahSort: persisted.surahSort || 'ramah-anak', // 'mushaf' | 'ramah-anak'
  skor: persisted.skor,
  levelSelesai: persisted.levelSelesai,
  // Kesalahan Susun hari ini per ayat; tidak hilang saat susunan diulang.
  salahHariIni: persisted.salahHariIni ? { ...persisted.salahHariIni } : {},
  // Susun yang belum selesai (nyawa & kata terpasang) per ayat.
  susunTertunda: persisted.susunTertunda ? { ...persisted.susunTertunda } : {},
  progress: persisted.progress,
  // Tanggal-tanggal latihan (bintang mingguan tidak padam saat ayat diulang).
  hariLatihan: Array.isArray(persisted.hariLatihan) ? [...persisted.hariLatihan] : [],
  surahDiunduh: Array.isArray(persisted.surahDiunduh) ? [...persisted.surahDiunduh] : [],
  terakhirEkspor: persisted.terakhirEkspor,
  pengingatCadanganDitutup: persisted.pengingatCadanganDitutup,
  pengenalanSelesai: persisted.pengenalanSelesai === true,

  // State gameplay interaktif Susun Ayat
  game: {
    placedCount: 0,
    lives: MAX_LIVES,
    kesalahan: 0,
    status: 'playing', // 'playing' | 'won' | 'failed'
    options: [], // Array<{ id: string, arab: string, isDistractor: boolean, used: boolean }>
    feedbackText: 'Ketuk kata pertama.',
    feedbackType: 'neutral', // 'neutral' | 'correct' | 'wrong' | 'complete'
    wrongOptionId: null,
    // MP-12 (mode periksa jawaban): kata ditaruh dulu, dinilai saat "Periksa".
    periksa: false,
    placedIds: [], // Array id opsi sesuai urutan di baris ayat
    dicek: false,
    salahIds: [],
  },

  // State interaksi mode baca / potongan / uji
  selectedChunkIndex: null,
  concealedChunkIndices: new Set(),
  revealedClozeIndices: new Set(),
  isUjiRevealed: false,
  confirmingReset: false,
  semuaSurahTampil: false, // rak Dampingi sedang dibuka penuh (tidak disimpan)
};

function persistState() {
  const surah = getCurrentSurah();
  const ayah = getCurrentAyah();
  if (surah && ayah && !sesi) {
    AppState.ayatTerakhir = {
      surahId: surah.id,
      nomor: ayah.nomor,
      index: AppState.activeAyahIndex,
    };
  }
  saveProgressState(sesi ? { ...AppState, ...sesi.semula } : AppState);
}

function getCurrentSurah() {
  if (!AppState.dataset) return null;
  const luar = AppState.luar.get(AppState.activeSurahId);
  if (luar) return luar;
  return (
    AppState.dataset.surah.find((s) => s.id === AppState.activeSurahId) ||
    AppState.dataset.surah[0]
  );
}

function isJuz30Surah(surahId = AppState.activeSurahId) {
  return Boolean(AppState.dataset?.byId?.has(surahId));
}

function cariSurahKatalog(surahId) {
  return AppState.katalog?.surah?.find((s) => s.id === surahId) || null;
}

/** Surah 1–77 yang teksnya pernah diunduh; dipakai untuk kartu Juz di Beranda. */
function catatSurahDiunduh(surahId) {
  if (!surahId || isJuz30Surah(surahId)) return;
  if (AppState.surahDiunduh.includes(surahId)) return;
  AppState.surahDiunduh = [...AppState.surahDiunduh, surahId];
  persistState();
  renderHomeJuz();
  if (AppState.activeView === 'rak' && AppState.juzAktif) renderJuz();
}

/**
 * Pulihkan daftar unduhan dari progres lama (sebelum ada field surahDiunduh)
 * dan dari surah aktif yang baru dimuat saat bootstrap.
 */
function sinkronkanSurahDiunduh() {
  const kandidat = new Set(AppState.surahDiunduh);
  for (const id of Object.keys(AppState.progress || {})) kandidat.add(id);
  for (const key of AppState.levelSelesai || []) {
    const id = String(key).split(':')[0];
    if (id) kandidat.add(id);
  }
  for (const id of AppState.luar.keys()) kandidat.add(id);
  let berubah = false;
  for (const id of kandidat) {
    if (isJuz30Surah(id)) continue;
    if (!cariSurahKatalog(id)?.file) continue;
    if (!AppState.surahDiunduh.includes(id)) {
      AppState.surahDiunduh.push(id);
      berubah = true;
    }
  }
  if (berubah) persistState();
}

/** Muat surah 1–77 sekali saja; sesudahnya dibaca dari memori dan cache Service Worker. */
async function muatSurahJelajah(surahId) {
  if (AppState.dataset?.byId?.has(surahId)) {
    return AppState.dataset.byId.get(surahId);
  }
  if (AppState.luar.has(surahId)) {
    return AppState.luar.get(surahId);
  }
  const entri = cariSurahKatalog(surahId);
  if (!entri?.file) {
    throw new Error('Surah ini belum tersedia untuk dijelajahi.');
  }
  const surah = await DatasetLoader.loadSurahFile(entri.file);
  if (surah.id !== surahId) {
    throw new Error('Berkas surah tidak cocok dengan katalog.');
  }
  AppState.luar.set(surah.id, surah);
  catatSurahDiunduh(surah.id);
  return surah;
}

function getCurrentAyah() {
  const surah = getCurrentSurah();
  if (!surah) return null;
  const safeIndex = Math.max(0, Math.min(AppState.activeAyahIndex, surah.ayat.length - 1));
  AppState.activeAyahIndex = safeIndex;
  return surah.ayat[safeIndex];
}

function getAyahProgress(surahId, ayahNomor) {
  const surahMap = AppState.progress[surahId];
  const entry = surahMap?.[String(ayahNomor)];
  return {
    ...entry,
    status: entry?.status || 'belum',
    repeats: Number.isFinite(entry?.repeats) ? entry.repeats : 0,
  };
}

let sudahMintaSimpanProgres = false;

/**
 * Minta browser menjaga progres (navigator.storage.persist()) sekali saja,
 * setelah bintang mingguan pertama didapat. Tanpa tampilan; bila tidak
 * didukung atau ditolak, diam dan aplikasi tetap berjalan seperti biasa.
 */
function mintaSimpanProgres() {
  if (sudahMintaSimpanProgres) return;
  sudahMintaSimpanProgres = true;
  try {
    const penyimpanan = navigator.storage;
    if (!penyimpanan || typeof penyimpanan.persist !== 'function') return;
    const janji = penyimpanan.persist();
    if (janji && typeof janji.catch === 'function') janji.catch(() => {});
  } catch {
    // Diabaikan: aplikasi tetap normal.
  }
}

function setAyahProgress(surahId, ayahNomor, patch) {
  if (!AppState.progress[surahId]) {
    AppState.progress[surahId] = {};
  }
  const current = getAyahProgress(surahId, ayahNomor);
  const hariLatihanSebelum = AppState.hariLatihan.length;
  if (patch.status === 'hafal' || patch.status === 'ulang') {
    // Hari latihan dicatat terpisah dari tanggal "terakhir" tiap ayat.
    AppState.hariLatihan = tambahHariLatihan(AppState.hariLatihan, hariIni());
  }
  AppState.progress[surahId][String(ayahNomor)] = {
    ...current,
    ...patch,
    // Setiap kali ayat ditandai hafal/ulang, jadwal muraja'ah diperbarui.
    ...(patch.status === 'hafal' || patch.status === 'ulang'
      ? jadwalkan(current, patch.status === 'hafal')
      : {}),
  };
  const latarBaru = perbaruiLatarTerbuka();
  persistState();
  if (hariLatihanSebelum === 0 && AppState.hariLatihan.length > 0) {
    // Bintang mingguan pertama didapat: sekali saja minta penyimpanan awet.
    mintaSimpanProgres();
  }
  if (latarBaru.length) {
    // Tunggu satu tick: bila ayat ini menuntaskan surah, modal selebrasi
    // sudah tampil dan toast akan diantre sampai modalnya ditutup.
    setTimeout(() => tampilkanToastLatar(latarBaru), 0);
    renderLatarGrid();
  }
  if (!sesi) ringkasanSesi = '';
  renderKartuMurajaah();
}

function markLevelCompleted(surahId, ayahNomor) {
  const key = makeLevelKey(surahId, ayahNomor);
  if (!AppState.levelSelesai.includes(key)) {
    AppState.levelSelesai = [...AppState.levelSelesai, key];
  }
}

function getSurahHafalCount(surah) {
  if (!surah || !Array.isArray(surah.ayat)) return 0;
  let count = 0;
  for (const item of surah.ayat) {
    if (getAyahProgress(surah.id, item.nomor).status === 'hafal') {
      count += 1;
    }
  }
  return count;
}

function isSurahCompleted(surah) {
  if (!surah || !Array.isArray(surah.ayat) || surah.ayat.length === 0) {
    return false;
  }
  return getSurahHafalCount(surah) >= surah.ayat.length;
}

function getOrderedPlayableSurahs(sortMode = AppState.surahSort) {
  const list = AppState.dataset?.surah ? [...AppState.dataset.surah] : [];
  if (sortMode === 'ramah-anak') {
    list.sort((a, b) => b.nomor - a.nomor);
  } else {
    list.sort((a, b) => a.nomor - b.nomor);
  }
  return list;
}

function getNextPlayableSurah(currentSurahId) {
  const ordered = getOrderedPlayableSurahs(AppState.surahSort);
  if (ordered.length <= 1) return null;
  const idx = ordered.findIndex((s) => s.id === currentSurahId);
  if (idx === -1) return ordered[0];
  return ordered[(idx + 1) % ordered.length];
}

/** Lanjutan untuk surah Juz 30 (objek surah) atau surah Jelajah (entri katalog). */
function getNextSurahUntuk(surah) {
  if (!surah) return null;
  if (isJuz30Surah(surah.id)) return getNextPlayableSurah(surah.id);
  const entri = cariSurahKatalog(surah.id);
  if (!entri) return null;
  return AppState.katalog?.surah?.find((s) => s.nomor === entri.nomor + 1) || null;
}

/* ============================================================================
   4. Logika Gameplay Interaktif (Susun Ayat) & Mode Cloze
   ============================================================================ */

function buildOptionsForAyah(surah, ayah) {
  const realOptions = ayah.potongan.map((chunk, index) => ({
    id: `chunk-${index}`,
    arab: chunk.arab,
    isDistractor: false,
    used: false,
  }));

  const usedArabSet = new Set(realOptions.map((item) => item.arab));
  const minOptions = 4;
  const distractors = [];

  if (realOptions.length < minOptions && surah && Array.isArray(surah.ayat)) {
    const candidatePool = [];
    for (const otherAyah of surah.ayat) {
      if (otherAyah.nomor === ayah.nomor) continue;
      for (const p of otherAyah.potongan) {
        if (!usedArabSet.has(p.arab)) {
          candidatePool.push(p.arab);
        }
      }
    }

    const addFromPool = (pool) => {
      const shuffledCandidates = shuffleArray(pool);
      for (const arabText of shuffledCandidates) {
        if (realOptions.length + distractors.length >= minOptions) break;
        if (usedArabSet.has(arabText)) continue;
        usedArabSet.add(arabText);
        distractors.push({
          id: `dist-${distractors.length}`,
          arab: arabText,
          isDistractor: true,
          used: false,
        });
      }
    };

    addFromPool(candidatePool);

    // Fallback untuk surah sangat pendek (3 ayat) agar tetap memiliki 4 pilihan kata
    if (
      realOptions.length + distractors.length < minOptions &&
      AppState.dataset?.surah
    ) {
      const fallbackPool = [];
      for (const otherSurah of AppState.dataset.surah) {
        if (otherSurah.id === surah.id) continue;
        for (const otherAyah of otherSurah.ayat) {
          for (const p of otherAyah.potongan) {
            if (!usedArabSet.has(p.arab)) {
              fallbackPool.push(p.arab);
            }
          }
        }
      }
      addFromPool(fallbackPool);
    }
  }

  return shuffleArray([...realOptions, ...distractors]);
}

/**
 * Menyimpan nyawa + susunan yang belum selesai untuk ayat aktif.
 * Entri dihapus bila ayat sudah selesai atau belum ada yang berubah.
 */
function simpanSusunTertunda() {
  const surah = getCurrentSurah();
  const ayah = getCurrentAyah();
  if (!surah || !ayah) return;
  const kunci = makeLevelKey(surah.id, ayah.nomor);
  const g = AppState.game;
  const total = ayah.potongan.length;
  const kosong =
    g.placedCount === 0 && g.lives === MAX_LIVES && g.kesalahan === 0 && !g.wrongOptionId;
  const peta = { ...AppState.susunTertunda };
  const penuhTapiBelumDicek = g.periksa && g.placedCount > 0;
  if (g.status === 'won' || kosong || (g.placedCount >= total && !penuhTapiBelumDicek)) {
    delete peta[kunci];
  } else {
    const salah = g.wrongOptionId ? g.options.find((o) => o.id === g.wrongOptionId) : null;
    const placedArab = g.periksa
      ? g.placedIds.filter(Boolean).map((id) => g.options.find((o) => o.id === id)?.arab || '').filter(Boolean)
      : null;
    peta[kunci] = {
      placedCount: g.placedCount,
      lives: g.lives,
      kesalahan: g.kesalahan,
      wrongArab: salah ? salah.arab : null,
      ...(g.periksa ? { periksa: true, placedArab } : {}),
    };
  }
  AppState.susunTertunda = peta;
}

/**
 * Menyiapkan papan Susun untuk ayat aktif.
 * @param {{ segar?: boolean }} opsi segar=true memulai ulang (buang simpanan).
 */
function prepareSusunForCurrentAyah({ segar = false } = {}) {
  const surah = getCurrentSurah();
  const ayah = getCurrentAyah();
  if (!surah || !ayah) return;

  const kunci = makeLevelKey(surah.id, ayah.nomor);
  const total = ayah.potongan.length;
  const options = buildOptionsForAyah(surah, ayah);
  // MP-12: hanya preset Mandiri, dan hanya bila pengaturannya dinyalakan.
  const periksa = AppState.presetAnak === 'mandiri' && AppState.periksaSusun === true;

  if (segar) {
    const peta = { ...AppState.susunTertunda };
    delete peta[kunci];
    AppState.susunTertunda = peta;
  }

  const tersimpan = !segar ? AppState.susunTertunda[kunci] : null;
  const modeCocok = Boolean(tersimpan) && (tersimpan.periksa === true) === periksa;
  const sah =
    modeCocok &&
    Number.isInteger(tersimpan.placedCount) &&
    tersimpan.placedCount >= 0 &&
    tersimpan.placedCount <= (periksa ? total : total - 1) &&
    Number.isInteger(tersimpan.lives) &&
    tersimpan.lives >= 0 &&
    tersimpan.lives <= MAX_LIVES;

  if (sah) {
    const placedIds = periksa ? Array(total).fill(null) : [];
    if (periksa) {
      // Susunan mode periksa dipulihkan dari teks katanya, slot tetap di posisinya.
      let slot = 0;
      for (const arab of Array.isArray(tersimpan.placedArab) ? tersimpan.placedArab : []) {
        const opt = options.find((o) => !o.used && o.arab === arab);
        if (!opt) continue;
        opt.used = true;
        placedIds[slot] = opt.id;
        slot += 1;
      }
    } else {
      // Kata yang sudah terpasang = potongan awal (id chunk-0..N), sembunyikan lagi.
      for (let i = 0; i < tersimpan.placedCount; i++) {
        const opt = options.find((o) => o.id === `chunk-${i}`);
        if (opt) {
          opt.used = true;
          placedIds.push(opt.id);
        }
      }
    }
    const placedCount = periksa ? placedIds.length : tersimpan.placedCount;
    let wrongOptionId = null;
    if (!periksa && tersimpan.wrongArab && tersimpan.lives > 0) {
      const opt = options.find((o) => !o.used && o.arab === tersimpan.wrongArab);
      if (opt) wrongOptionId = opt.id;
    }
    const gagal = tersimpan.lives <= 0;
    AppState.game = {
      placedCount: periksa ? placedIds.filter(Boolean).length : tersimpan.placedCount,
      lives: tersimpan.lives,
      kesalahan: Number.isInteger(tersimpan.kesalahan) ? tersimpan.kesalahan : 0,
      status: gagal ? 'failed' : 'playing',
      options,
      feedbackText: gagal
        ? 'Tidak apa-apa! Baca ayatnya dulu, lalu coba lagi.'
        : periksa
        ? placedCount >= total
          ? 'Semua kata sudah dipilih. Ketuk "Periksa" bila sudah yakin.'
          : placedCount > 0
          ? 'Ketuk kata berikutnya. Ketuk kata terpasang untuk melepasnya.'
          : 'Ketuk kata pertama.'
        : tersimpan.placedCount > 0
        ? 'Lanjutkan susunan. Ketuk kata berikutnya.'
        : 'Ketuk kata pertama.',
      feedbackType: gagal ? 'wrong' : 'neutral',
      wrongOptionId,
      periksa,
      placedIds,
      dicek: false,
      salahIds: [],
    };
    return;
  }

  AppState.game = {
    placedCount: 0,
    lives: MAX_LIVES,
    kesalahan: 0,
    status: 'playing',
    options,
    feedbackText: 'Ketuk kata pertama.',
    feedbackType: 'neutral',
    wrongOptionId: null,
    periksa,
    placedIds: periksa ? Array(total).fill(null) : [],
    dicek: false,
    salahIds: [],
  };
}

function handleGameOptionTap(optionId) {
  const surah = getCurrentSurah();
  const ayah = getCurrentAyah();
  if (!surah || !ayah || AppState.game.status !== 'playing') return;

  const option = AppState.game.options.find((item) => item.id === optionId);
  if (!option || option.used) return;

  // MP-12: mode "periksa jawaban" — kata hanya ditaruh dulu, dinilai saat "Periksa".
  if (AppState.game.periksa) {
    taruhKataPeriksa(option);
    return;
  }

  // Kata yang baru dipilih salah terkunci sampai kata benar berikutnya terpasang.
  if (AppState.game.wrongOptionId === option.id) return;

  const expectedChunk = ayah.potongan[AppState.game.placedCount];
  if (!expectedChunk) return;

  let shouldCelebrateSurah = false;

  if (option.arab === expectedChunk.arab) {
    // Jawaban benar: masukkan kata ke baris ayat & tambah skor
    option.used = true;
    AppState.game.placedCount += 1;
    AppState.game.wrongOptionId = null;
    AppState.skor += POINTS_PER_WORD;

    const isFinished = AppState.game.placedCount >= ayah.potongan.length;
    if (isFinished) {
      shouldCelebrateSurah = tuntaskanSusun(surah, ayah);
    } else {
      AppState.game.feedbackType = 'correct';
      AppState.game.feedbackText = `Tepat! +${POINTS_PER_WORD} poin. Ketuk kata berikutnya.`;
      simpanSusunTertunda();
      persistState();
      SFX.playCorrect();
    }
  } else {
    // Jawaban salah: kurangi nyawa/hati dan catat sebagai kesalahan.
    // Catatan hari ini ikut disimpan agar tidak hilang saat susunan diulang.
    AppState.game.kesalahan += 1;
    AppState.salahHariIni = catatSalahSusun(
      AppState.salahHariIni,
      makeLevelKey(surah.id, ayah.nomor)
    );
    AppState.game.lives = Math.max(0, AppState.game.lives - 1);
    AppState.game.wrongOptionId = option.id;
    AppState.game.feedbackType = 'wrong';
    SFX.playWrong();

    if (AppState.game.lives <= 0) {
      AppState.game.status = 'failed';
      AppState.game.feedbackText =
        'Tidak apa-apa! Baca ayatnya dulu, lalu coba lagi.';
      const currentProgress = getAyahProgress(surah.id, ayah.nomor);
      if (currentProgress.status !== 'hafal') {
        setAyahProgress(surah.id, ayah.nomor, { status: 'ulang' });
      }
    } else {
      AppState.game.feedbackText = `Belum tepat. Coba kata yang lain, ya!`;
    }
    simpanSusunTertunda();
    persistState();
  }

  const asal = dom.assemblyLine.getBoundingClientRect();
  tutupGiliranSusun(surah, asal, shouldCelebrateSurah);
}

/**
 * Ayat selesai disusun: poin, bonus, status hafalan/ulang, dan tanda selebrasi.
 * Dipakai oleh susun biasa maupun mode "periksa jawaban" (MP-12).
 * @returns {boolean} true bila perlu membuka modal selebrasi surah.
 */
function tuntaskanSusun(surah, ayah) {
  let shouldCelebrateSurah = false;
  const wasSurahComplete = semuaAyatTertulis(surah);
  const isLastAyahInSurah = AppState.activeAyahIndex >= surah.ayat.length - 1;
  const bonus = AppState.game.lives === MAX_LIVES ? BONUS_PERFECT : BONUS_STANDARD;
  AppState.skor += bonus;
  AppState.game.status = 'won';
  AppState.game.feedbackType = 'complete';
  // Tanpa kesalahan -> hafal; dengan kesalahan -> perlu diulang (kecuali
  // sudah hafal sebelumnya). Halaman mushaf tetap terisi pada kedua kasus.
  const kunciAyat = makeLevelKey(surah.id, ayah.nomor);
  const kesalahanHariIni = Math.max(
    AppState.game.kesalahan,
    salahSusunHariIni(AppState.salahHariIni, kunciAyat)
  );
  const hasil = statusSetelahSusun({
    kesalahan: kesalahanHariIni,
    statusLama: getAyahProgress(surah.id, ayah.nomor).status,
  });
  AppState.game.feedbackText = hasil.pesan;
  // Ayat selesai: nyawa & susunan tersimpan untuk ayat ini dibuang (mulai 3 lagi).
  simpanSusunTertunda();

  markLevelCompleted(surah.id, ayah.nomor);
  setAyahProgress(surah.id, ayah.nomor, { status: hasil.status });

  const nowSurahComplete = semuaAyatTertulis(surah);
  if (nowSurahComplete && (!wasSurahComplete || isLastAyahInSurah)) {
    shouldCelebrateSurah = true;
    SFX.playCelebration();
  } else {
    SFX.playComplete();
  }
  return shouldCelebrateSurah;
}

/** Gambar ulang papan Susun; bila menang, ayat "terbang" ke halaman mushaf. */
function tutupGiliranSusun(surah, asal, shouldCelebrateSurah) {
  renderSurahProgress();
  renderAyahCard();
  renderAyahGrid();

  if (AppState.game.status !== 'won') return;
  const gulirSebelum = window.scrollY;
  dom.halaman.scrollIntoView({ block: 'nearest', behavior: 'instant' });
  asal.y += gulirSebelum - window.scrollY;
  terbangkanAyat(dom.halamanGulir, asal).then(() => {
    if (shouldCelebrateSurah && getCurrentSurah() === surah && isJuz30Surah(surah.id)) {
      openCelebrationModal(surah);
    }
  });
}

/* ---- MP-12: periksa jawaban setelah semua kata dipilih ------------------- */

/** Menaruh satu kata di baris ayat tanpa menilai benar/salah. */
function taruhKataPeriksa(option) {
  const surah = getCurrentSurah();
  const ayah = getCurrentAyah();
  const g = AppState.game;
  if (!surah || !ayah || !g.periksa || g.status !== 'playing') return;

  const total = ayah.potongan.length;
  const kosong = g.placedIds.indexOf(null);
  if (kosong === -1) return;

  option.used = true;
  g.placedIds[kosong] = option.id;
  g.placedCount = g.placedIds.filter(Boolean).length;
  g.dicek = false;
  g.salahIds = [];
  g.feedbackType = 'neutral';
  g.feedbackText =
    g.placedCount >= total
      ? 'Semua kata sudah dipilih. Ketuk "Periksa" bila sudah yakin.'
      : 'Ketuk kata berikutnya. Ketuk kata terpasang untuk melepasnya.';

  SFX.playTap();
  simpanSusunTertunda();
  persistState();
  renderSusunGameplay(surah, ayah);
}

/** Melepas kata terpasang: sebelum diperiksa semua bisa dilepas, sesudahnya hanya yang salah. */
function lepasKataSusun(optionId) {
  const surah = getCurrentSurah();
  const ayah = getCurrentAyah();
  const g = AppState.game;
  if (!surah || !ayah || !g.periksa || g.status !== 'playing') return;

  const posisi = g.placedIds.indexOf(optionId);
  if (posisi === -1) return;
  if (g.dicek && !g.salahIds.includes(optionId)) return;

  const opt = g.options.find((o) => o.id === optionId);
  if (opt) opt.used = false;
  // Slot dikosongkan, bukan digeser: kata lain tetap di posisinya.
  g.placedIds[posisi] = null;
  g.placedCount = g.placedIds.filter(Boolean).length;
  g.salahIds = g.salahIds.filter((id) => id !== optionId);
  g.dicek = false;
  g.feedbackType = 'neutral';
  g.feedbackText = 'Kata dilepas. Pilih kata pengganti, lalu ketuk "Periksa".';

  SFX.playTap();
  simpanSusunTertunda();
  persistState();
  renderSusunGameplay(surah, ayah);
}

/** Tombol "Periksa": menilai semua kata sekaligus. Nyawa dan bintang tetap seperti biasa. */
function periksaJawabanSusun() {
  const surah = getCurrentSurah();
  const ayah = getCurrentAyah();
  const g = AppState.game;
  if (!surah || !ayah || !g.periksa || g.status !== 'playing' || g.dicek) return;
  const total = ayah.potongan.length;
  if (g.placedIds.length !== total || g.placedIds.includes(null)) return;

  const salah = [];
  g.placedIds.forEach((id, i) => {
    const opt = g.options.find((o) => o.id === id);
    if (!opt || opt.arab !== ayah.potongan[i].arab) salah.push(id);
  });
  g.dicek = true;
  g.salahIds = salah;

  if (salah.length === 0) {
    AppState.skor += POINTS_PER_WORD * total;
    SFX.playCorrect();
    const shouldCelebrateSurah = tuntaskanSusun(surah, ayah);
    const asal = dom.assemblyLine.getBoundingClientRect();
    persistState();
    tutupGiliranSusun(surah, asal, shouldCelebrateSurah);
    return;
  }

  // Tiap kata salah = satu kesalahan dan satu nyawa, seperti salah ketuk biasa.
  for (let i = 0; i < salah.length; i += 1) {
    g.kesalahan += 1;
    AppState.salahHariIni = catatSalahSusun(
      AppState.salahHariIni,
      makeLevelKey(surah.id, ayah.nomor)
    );
  }
  g.lives = Math.max(0, g.lives - salah.length);
  g.feedbackType = 'wrong';
  SFX.playWrong();

  if (g.lives <= 0) {
    g.status = 'failed';
    g.feedbackText = 'Tidak apa-apa! Baca ayatnya dulu, lalu coba lagi.';
    const currentProgress = getAyahProgress(surah.id, ayah.nomor);
    if (currentProgress.status !== 'hafal') {
      setAyahProgress(surah.id, ayah.nomor, { status: 'ulang' });
    }
  } else {
    g.feedbackText = `Ada ${salah.length} kata belum tepat. Ketuk kata bertanda merah untuk melepasnya.`;
  }

  simpanSusunTertunda();
  persistState();
  renderSurahProgress();
  renderAyahCard();
  renderAyahGrid();
}

function prepareClozeForCurrentAyah(randomize = false) {
  const ayah = getCurrentAyah();
  AppState.concealedChunkIndices = new Set();
  AppState.revealedClozeIndices = new Set();
  AppState.selectedChunkIndex = null;

  if (!ayah || !ayah.potongan.length) return;

  const total = ayah.potongan.length;
  if (randomize) {
    const targetCount = Math.max(1, Math.ceil(total / 2));
    const indices = shuffleArray(Array.from({ length: total }, (_, idx) => idx));
    indices.slice(0, targetCount).forEach((idx) => AppState.concealedChunkIndices.add(idx));
  } else {
    for (let i = 0; i < total; i++) {
      if (i % 2 === 1) {
        AppState.concealedChunkIndices.add(i);
      }
    }
    if (AppState.concealedChunkIndices.size === 0 && total > 0) {
      AppState.concealedChunkIndices.add(total - 1);
    }
  }
}

/* ============================================================================
   5. Referensi Elemen DOM
   ============================================================================ */

const dom = {
  html: document.documentElement,
  themeColorMeta: document.querySelector('meta[name="theme-color"]'),

  statusScreen: document.getElementById('status-screen'),
  statusMessage: document.getElementById('status-message'),
  btnRetryLoad: document.getElementById('btn-retry-load'),
  workspace: document.getElementById('workspace'),

  // Profil anak (A10)
  kartuProfil: document.getElementById('kartu-profil'),
  profilDaftar: document.getElementById('profil-daftar'),
  btnTambahProfil: document.getElementById('btn-tambah-profil'),
  profilFeedback: document.getElementById('profil-feedback'),
  btnProfilBeranda: document.getElementById('btn-profil-beranda'),

  navLinks: document.querySelectorAll('button[data-view]'),
  btnMuteToggle: document.getElementById('btn-mute-toggle'),
  iconSoundOn: document.getElementById('icon-sound-on'),
  iconSoundOff: document.getElementById('icon-sound-off'),
  btnInstallPwa: document.getElementById('btn-install-pwa'),
  btnInstallTop: document.getElementById('btn-install-top'),

  surahTitle: document.getElementById('surah-title'),
  surahMeta: document.getElementById('surah-meta'),
  surahArabicName: document.getElementById('surah-arabic-name'),
  progressSummary: document.getElementById('progress-summary'),
  progressBar: document.getElementById('progress-bar'),
  progressFill: document.getElementById('progress-fill'),

  modeButtons: document.querySelectorAll('.mode-btn'),
  ayahPosition: document.getElementById('ayah-position'),
  ayahStatusText: document.getElementById('ayah-status-text'),
  livesIndicator: document.getElementById('lives-indicator'),
  livesHearts: document.getElementById('lives-hearts'),
  livesText: document.getElementById('lives-text'),
  btnRepeat: document.getElementById('btn-repeat'),
  repeatLabel: document.getElementById('repeat-label'),
  bismillahLine: document.getElementById('bismillah-line'),

  // Audio qari per ayat
  dengar: document.getElementById('dengar'),
  btnDengar: document.getElementById('btn-dengar'),
  btnUlangAudio: document.getElementById('btn-ulang-audio'),
  btnUnduhAudio: document.getElementById('btn-unduh-audio'),
  dengarLabel: document.getElementById('dengar-label'),
  dengarStatus: document.getElementById('dengar-status'),
  audioAyah: document.getElementById('audio-ayah'),
  rekamBar: document.getElementById('rekam-bar'),
  btnRekam: document.getElementById('btn-rekam'),
  btnDengarRekaman: document.getElementById('btn-dengar-rekaman'),
  rekamStatus: document.getElementById('rekam-status'),
  audioModal: document.getElementById('audio-modal'),
  btnAudioTutup: document.getElementById('btn-audio-tutup'),
  audioModalJudul: document.getElementById('audio-modal-judul'),
  audioModalDesc: document.getElementById('audio-modal-desc'),
  audioModalInfo: document.getElementById('audio-modal-info'),
  audioProgress: document.getElementById('audio-progress'),
  audioProgressLabel: document.getElementById('audio-progress-label'),
  audioProgressPersen: document.getElementById('audio-progress-persen'),
  audioProgressTrack: document.getElementById('audio-progress-track'),
  audioProgressFill: document.getElementById('audio-progress-fill'),
  audioProgressDetail: document.getElementById('audio-progress-detail'),
  audioFeedback: document.getElementById('audio-feedback'),
  btnAudioUtama: document.getElementById('btn-audio-utama'),
  btnAudioOnline: document.getElementById('btn-audio-online'),
  btnAudioBatal: document.getElementById('btn-audio-batal'),

  // Susun Ayat Gameplay DOM
  susunStage: document.getElementById('susun-stage'),
  assemblyStep: document.getElementById('assembly-step'),
  assemblyLine: document.getElementById('assembly-line'),
  gameFeedback: document.getElementById('game-feedback'),
  gameFeedbackText: document.getElementById('game-feedback-text'),
  btnRestartLevel: document.getElementById('btn-restart-level'),
  optionsSection: document.getElementById('options-section'),
  susunPengecoh: document.getElementById('susun-pengecoh'),
  optionsBank: document.getElementById('options-bank'),
  gameOutcomeBar: document.getElementById('game-outcome-bar'),
  btnGameRetry: document.getElementById('btn-game-retry'),
  btnGamePeek: document.getElementById('btn-game-peek'),
  btnGamePeriksa: document.getElementById('btn-game-periksa'),

  // Mode Baca / Potongan / Uji DOM
  arabicStage: document.getElementById('arabic-stage'),
  helperStrip: document.getElementById('helper-strip'),
  chunksContainer: document.getElementById('chunks-container'),
  ujiCover: document.getElementById('uji-cover'),
  ujiAyahNum: document.getElementById('uji-ayah-num'),
  btnRevealAyah: document.getElementById('btn-reveal-ayah'),
  chunkHint: document.getElementById('chunk-hint'),
  clozeControls: document.getElementById('cloze-controls'),
  btnShuffleCloze: document.getElementById('btn-shuffle-cloze'),
  btnRevealAllChunks: document.getElementById('btn-reveal-all-chunks'),

  btnToggleTranslation: document.getElementById('btn-toggle-translation'),
  ayahTranslation: document.getElementById('ayah-translation'),
  ayahNote: document.getElementById('ayah-note'),

  assessmentRow: document.querySelector('.assessment-row'),
  btnMarkUlang: document.getElementById('btn-mark-ulang'),
  btnMarkHafal: document.getElementById('btn-mark-hafal'),
  markUlangLabel: document.getElementById('mark-ulang-label'),
  markHafalLabel: document.getElementById('mark-hafal-label'),
  btnPrevAyah: document.getElementById('btn-prev-ayah'),
  btnNextAyah: document.getElementById('btn-next-ayah'),

  surahSelect: document.getElementById('surah-select'),
  datasetSource: document.getElementById('dataset-source'),
  filterButtons: document.querySelectorAll('.filter-btn'),
  ayahGrid: document.getElementById('ayah-grid'),
  ayahGridEmpty: document.getElementById('ayah-grid-empty'),

  sizeButtons: document.querySelectorAll('.size-btn[data-size]'),
  fontButtons: document.querySelectorAll('.font-btn'),
  latihanButtons: document.querySelectorAll('.latihan-btn'),
  settingPeriksa: document.getElementById('setting-periksa-susun'),
  periksaButtons: document.querySelectorAll('.periksa-btn'),
  surahSortButtons: document.querySelectorAll('.surah-sort-btn'),
  tajwidButtons: document.querySelectorAll('.tajwid-btn'),
  tajwidLegendList: document.getElementById('tajwid-legend-list'),
  btnThemePanel: document.getElementById('btn-theme-panel'),
  petunjukTajwid: document.getElementById('petunjuk-tajwid'),
  latarGrid: document.getElementById('latar-grid'),
  latarInfo: document.getElementById('latar-info'),
  toastLatar: document.getElementById('toast-latar'),
  toastLatarTeks: document.getElementById('toast-latar-teks'),
  btnToastLatarPasang: document.getElementById('btn-toast-latar-pasang'),
  btnToastLatarTutup: document.getElementById('btn-toast-latar-tutup'),
  btnResetProgress: document.getElementById('btn-reset-progress'),
  btnResetConfirm: document.getElementById('btn-reset-confirm'),
  btnResetCancel: document.getElementById('btn-reset-cancel'),

  // Backup Export / Import DOM
  btnExportProgress: document.getElementById('btn-export-progress'),
  btnImportProgress: document.getElementById('btn-import-progress'),
  inputImportProgress: document.getElementById('input-import-progress'),
  backupFeedback: document.getElementById('backup-feedback'),
  // Bagikan aplikasi
  btnBagikan: document.getElementById('btn-bagikan'),
  bagikanStatus: document.getElementById('bagikan-status'),
  // Pengingat harian lewat kalender HP (MP-13)
  pengingatJam: document.getElementById('pengingat-jam'),
  btnPengingatKalender: document.getElementById('btn-pengingat-kalender'),
  pengingatStatus: document.getElementById('pengingat-status'),
  // Kirim masukan (MP-23)
  formMasukan: document.getElementById('form-masukan'),
  masukanNama: document.getElementById('masukan-nama'),
  masukanIsi: document.getElementById('masukan-isi'),
  masukanJebakan: document.getElementById('masukan-jebakan'),
  btnKirimMasukan: document.getElementById('btn-kirim-masukan'),
  btnKirimMasukanTeks: document.getElementById('btn-kirim-masukan-teks'),
  masukanStatus: document.getElementById('masukan-status'),
  halaman: document.getElementById('halaman-mushaf'),
  halamanJudulLatin: document.getElementById('halaman-judul-latin'),
  halamanJudulArab: document.getElementById('halaman-judul-arab'),
  halamanJudulArti: document.getElementById('halaman-judul-arti'),
  halamanBismillah: document.getElementById('halaman-bismillah'),
  halamanGulir: document.getElementById('halaman-gulir'),
  halamanIsi: document.getElementById('halaman-isi'),
  halamanInfo: document.getElementById('halaman-info'),
  halamanBintang: document.getElementById('halaman-bintang'),
  btnHalaman: document.getElementById('btn-halaman'),
  kartuMurajaah: document.getElementById('kartu-murajaah'),
  kartuMurajaahJumlah: document.getElementById('kartu-murajaah-jumlah'),
  btnMulaiMurajaah: document.getElementById('btn-mulai-murajaah'),
  barSesi: document.getElementById('bar-sesi'),
  barSesiInfo: document.getElementById('bar-sesi-info'),
  btnSesiLihat: document.getElementById('btn-sesi-lihat'),
  btnSesiKeluar: document.getElementById('btn-sesi-keluar'),
  btnSesiLupa: document.getElementById('btn-sesi-lupa'),
  btnSesiIngat: document.getElementById('btn-sesi-ingat'),
  backupReminder: document.getElementById('backup-reminder'),
  backupReminderTitle: document.getElementById('backup-reminder-title'),
  backupReminderText: document.getElementById('backup-reminder-text'),
  btnBackupReminderExport: document.getElementById('btn-backup-reminder-export'),
  btnCloseBackupReminder: document.getElementById('btn-close-backup-reminder'),

  offlineBanner: document.getElementById('offline-banner'),
  btnJelajah: document.getElementById('btn-jelajah'),
  jelajahModal: document.getElementById('jelajah-modal'),
  btnJelajahTutup: document.getElementById('btn-jelajah-tutup'),
  jelajahJuz: document.getElementById('jelajah-juz'),
  jelajahRingkas: document.getElementById('jelajah-ringkas'),
  jelajahDaftar: document.getElementById('jelajah-daftar'),
  jelajahFeedback: document.getElementById('jelajah-feedback'),
  pengenalanModal: document.getElementById('pengenalan-modal'),
  pengenalanLangkah: document.getElementById('pengenalan-langkah'),
  pengenalanIkon: document.getElementById('pengenalan-ikon'),
  pengenalanJudul: document.getElementById('pengenalan-judul'),
  pengenalanTeks: document.getElementById('pengenalan-teks'),
  pengenalanTitik: document.querySelectorAll('.pengenalan-titik'),
  pengenalanPilihan: document.getElementById('pengenalan-pilihan'),
  pengenalanPilihanButtons: document.querySelectorAll('.pengenalan-pilihan-btn'),
  btnPengenalanLanjut: document.getElementById('btn-pengenalan-lanjut'),
  btnPengenalanKembali: document.getElementById('btn-pengenalan-kembali'),
  btnPengenalanLewati: document.getElementById('btn-pengenalan-lewati'),
  btnCaraPakai: document.getElementById('btn-cara-pakai'),
  iosInstallModal: document.getElementById('ios-install-modal'),
  iosModalTitle: document.getElementById('ios-modal-title'),
  iosModalDesc: document.getElementById('ios-modal-desc'),
  iosModalSteps: document.getElementById('ios-modal-steps'),
  btnCloseIosModal: document.getElementById('btn-close-ios-modal'),

  // Rak "Hafalanku"
  rakInfo: document.getElementById('rak-info'),
  rakBuku: document.getElementById('rak-buku'),
  homeJuzDaftar: document.getElementById('home-juz-daftar'),
  btnHomeLatihan: document.querySelectorAll('.btn-home-latihan'),
  btnHomeUji: document.getElementById('btn-home-uji'),
  homeJuzInfo: document.getElementById('home-juz-info'),
  juzInline: document.getElementById('juz-inline'),
  juzJudul: document.getElementById('juz-judul'),
  juzInfo: document.getElementById('juz-info'),
  juzFeedback: document.getElementById('juz-feedback'),
  btnJuzKembali: document.getElementById('btn-juz-kembali'),
  bintangMinggu: document.getElementById('bintang-minggu'),
  bintangBeruntun: document.getElementById('bintang-beruntun'),
  btnSemuaSurah: document.getElementById('btn-semua-surah'),
  panduanPendamping: document.getElementById('panduan-pendamping'),
  btnLanjut: document.getElementById('btn-lanjut'),
  lanjutAjakan: document.getElementById('lanjut-ajakan'),
  lanjutSurah: document.getElementById('lanjut-surah'),

  // Modal Selebrasi Selesai Surah
  celebrationModal: document.getElementById('celebration-modal'),
  celebrationSparkles: document.getElementById('celebration-sparkles'),
  celebrationDesc: document.getElementById('celebration-desc'),
  celebrationMeta: document.getElementById('celebration-meta'),
  btnCelebrationNext: document.getElementById('btn-celebration-next'),
  btnCelebrationRepeat: document.getElementById('btn-celebration-repeat'),
  btnCelebrationClose: document.getElementById('btn-celebration-close'),
};

/* ============================================================================
   6. Fungsi Render UI
   ============================================================================ */

function createHeartSvg(isActive) {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '2');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  svg.setAttribute('class', `heart-icon ${isActive ? 'is-active' : 'is-lost'}`);

  const path = document.createElementNS(ns, 'path');
  path.setAttribute(
    'd',
    'M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z'
  );
  svg.appendChild(path);
  return svg;
}

function kemajuanLatar() {
  return hitungKemajuan(AppState.progress, AppState.dataset?.surah);
}

/** Panel latar di Pengaturan: yang terkunci menampilkan sisa syaratnya. */
function renderLatarGrid() {
  if (!dom.latarGrid) return;
  const kemajuan = kemajuanLatar();
  const terbukaJumlah = DAFTAR_LATAR.filter((latar) => AppState.latarTerbuka.includes(latar.id)).length;
  if (dom.latarInfo) {
    dom.latarInfo.textContent = `${terbukaJumlah}/${DAFTAR_LATAR.length} terbuka`;
  }

  dom.latarGrid.replaceChildren(
    ...DAFTAR_LATAR.map((latar) => {
      const terbuka = AppState.latarTerbuka.includes(latar.id);
      const aktif = AppState.latar === latar.id;
      const tombol = document.createElement('button');
      tombol.type = 'button';
      tombol.className = 'latar-pilihan';
      tombol.classList.toggle('is-aktif', aktif);
      tombol.classList.toggle('is-terkunci', !terbuka);
      tombol.dataset.latar = latar.id;
      tombol.disabled = !terbuka;
      tombol.setAttribute('aria-pressed', String(aktif));
      tombol.setAttribute(
        'aria-label',
        terbuka
          ? `Latar ${latar.nama}${aktif ? ', sedang dipakai' : ''}`
          : `Latar ${latar.nama}, terkunci, sisa ${sisaSyarat(latar.syarat, kemajuan)} ${satuanSyarat(latar.syarat)} lagi`
      );

      const contoh = document.createElement('span');
      contoh.className = 'latar-contoh';
      contoh.dataset.latar = latar.id;
      contoh.setAttribute('aria-hidden', 'true');

      const nama = document.createElement('span');
      nama.className = 'latar-nama';
      nama.textContent = latar.nama;

      const status = document.createElement('span');
      status.className = 'latar-status';
      if (terbuka) {
        status.textContent = aktif ? 'Dipakai' : 'Terbuka';
      } else {
        status.textContent = `Sisa ${sisaSyarat(latar.syarat, kemajuan)} ${satuanSyarat(latar.syarat)} lagi`;
      }

      tombol.append(contoh, nama, status);
      tombol.addEventListener('click', () => pasangLatar(latar.id));
      return tombol;
    })
  );
}

function pasangLatar(id) {
  if (!AppState.latarTerbuka.includes(id) || AppState.latar === id) return;
  SFX.playTap();
  AppState.latar = id;
  persistState();
  applyPreferencesToDOM();
}

/**
 * Buka latar yang syaratnya baru tercapai. Mengembalikan daftar latar yang
 * baru terbuka agar bisa diberitahukan ke anak.
 */
function perbaruiLatarTerbuka() {
  if (!AppState.dataset) return [];
  const kemajuan = kemajuanLatar();
  const baru = [];
  for (const latar of DAFTAR_LATAR) {
    if (!latar.syarat) continue;
    if (AppState.latarTerbuka.includes(latar.id)) continue;
    if (memenuhiSyarat(latar.syarat, kemajuan)) {
      AppState.latarTerbuka.push(latar.id);
      baru.push(latar);
    }
  }
  return baru;
}

let toastLatarTimer = null;
let toastLatarTertunda = [];

function sembunyikanToastLatar() {
  if (dom.toastLatar) dom.toastLatar.hidden = true;
  toastLatarTimer = null;
}

function tampilkanToastLatar(daftar) {
  if (!dom.toastLatar || !daftar.length) return;
  // Jangan menutupi modal selebrasi; tampilkan setelah modalnya ditutup.
  if (dom.celebrationModal && !dom.celebrationModal.hidden) {
    toastLatarTertunda.push(...daftar);
    return;
  }
  dom.toastLatarTeks.textContent = `Latar baru terbuka: ${daftar.map((l) => l.nama).join(', ')}!`;
  if (dom.btnToastLatarPasang) dom.btnToastLatarPasang.dataset.latar = daftar[0].id;
  dom.toastLatar.hidden = false;
  clearTimeout(toastLatarTimer);
  toastLatarTimer = setTimeout(sembunyikanToastLatar, 7000);
}

function applyPreferencesToDOM() {
  dom.html.dataset.theme = AppState.theme;
  dom.html.dataset.latar = AppState.latar;
  dom.html.dataset.arabicSize = AppState.arabicSize;
  dom.html.dataset.arabicFont = AppState.arabicFont;
  renderLatarGrid();

  const isDark = AppState.theme === 'dark';
  if (dom.themeColorMeta) {
    dom.themeColorMeta.setAttribute('content', isDark ? '#0F1614' : '#0F6B52');
  }
  dom.btnThemePanel.textContent = isDark ? 'Ganti ke Mode Terang' : 'Ganti ke Mode Gelap';

  dom.sizeButtons.forEach((btn) => {
    const active = btn.dataset.size === AppState.arabicSize;
    btn.classList.toggle('is-active', active);
    btn.setAttribute('aria-pressed', String(active));
  });

  dom.fontButtons.forEach((btn) => {
    const active = btn.dataset.font === AppState.arabicFont;
    btn.classList.toggle('is-active', active);
    btn.setAttribute('aria-pressed', String(active));
  });

  const mandiri = AppState.presetAnak === 'mandiri';
  dom.html.dataset.preset = AppState.presetAnak;
  dom.panduanPendamping.hidden = mandiri;
  dom.petunjukTajwid.hidden = mandiri;
  dom.btnHomeUji.hidden = !mandiri;
  dom.html.dataset.latihan = AppState.modeLengkap ? 'lengkap' : 'sederhana';
  dom.latihanButtons.forEach((btn) => {
    const active = (btn.dataset.lengkap === 'ya') === mandiri;
    btn.classList.toggle('is-active', active);
    btn.setAttribute('aria-pressed', String(active));
  });

  dom.surahSortButtons.forEach((btn) => {
    const active = btn.dataset.sort === AppState.surahSort;
    btn.classList.toggle('is-active', active);
    btn.setAttribute('aria-pressed', String(active));
  });

  // MP-12: pilihan "Periksa jawaban Susun" hanya untuk preset Mandiri.
  if (dom.settingPeriksa) dom.settingPeriksa.hidden = !mandiri;
  dom.periksaButtons.forEach((btn) => {
    const active = (btn.dataset.periksa === 'ya') === AppState.periksaSusun;
    btn.classList.toggle('is-active', active);
    btn.setAttribute('aria-pressed', String(active));
  });

  dom.html.dataset.tajwid = AppState.tajwidColors ? 'on' : 'off';
  dom.tajwidButtons.forEach((btn) => {
    const active = (btn.dataset.tajwid === 'on') === AppState.tajwidColors;
    btn.classList.toggle('is-active', active);
    btn.setAttribute('aria-pressed', String(active));
  });

  SFX.setMuted(AppState.soundMuted);
  if (dom.btnMuteToggle) {
    dom.btnMuteToggle.classList.toggle('is-muted', AppState.soundMuted);
    dom.btnMuteToggle.setAttribute('aria-pressed', String(AppState.soundMuted));
    dom.btnMuteToggle.setAttribute(
      'aria-label',
      AppState.soundMuted ? 'Aktifkan efek suara' : 'Matikan efek suara'
    );
    dom.btnMuteToggle.title = AppState.soundMuted
      ? 'Efek suara dimatikan'
      : 'Efek suara aktif';
  }
  if (dom.iconSoundOn && dom.iconSoundOff) {
    dom.iconSoundOn.hidden = AppState.soundMuted;
    dom.iconSoundOff.hidden = !AppState.soundMuted;
  }
}

/** Pasang preset anak/dewasa: satu jalur untuk tombol Pengaturan dan kartu "Untuk siapa?". */
function pasangPreset(preset) {
  AppState.presetAnak = preset === 'mandiri' ? 'mandiri' : 'dampingi';
  Object.assign(AppState, PRESET_ANAK[AppState.presetAnak]);
  AppState.semuaSurahTampil = false;
  applyPreferencesToDOM();
  renderRakMushaf();
  const tersembunyi = AppState.mode === 'potongan' || AppState.mode === 'uji';
  setPracticeMode(!AppState.modeLengkap && tersembunyi ? 'susun' : AppState.mode);
  persistState();
}

/** Juz yang diikuti daftar Surah Aktif: kartu juz terakhir diketuk, atau juz surah aktif. */
function juzUntukDaftar() {
  if (
    Number.isInteger(AppState.juzAktif) &&
    AppState.juzAktif >= 1 &&
    AppState.juzAktif <= 30
  ) {
    return AppState.juzAktif;
  }
  const aktif = getCurrentSurah();
  if (aktif && !isJuz30Surah(aktif.id)) {
    const entri = cariSurahKatalog(aktif.id);
    if (entri?.juz?.length) return entri.juz[0].juz;
  }
  return 30;
}

/** Surah yang siap dimainkan di sebuah juz: Juz 30 selalu, juz lain yang terunduh. */
function surahSiapDiJuz(juz) {
  if (juz === 30) return getOrderedPlayableSurahs(AppState.surahSort);
  const terunduh = new Set([...AppState.surahDiunduh, ...AppState.luar.keys()]);
  return surahDiJuz(juz)
    .filter((entri) => terunduh.has(entri.id) || isJuz30Surah(entri.id))
    .sort((a, b) => a.nomor - b.nomor);
}

function renderSurahSelector() {
  const aktif = getCurrentSurah();
  const juzUtama = juzUntukDaftar();

  // Kelompok per juz: juz yang diikuti lebih dulu, lalu juz lain yang punya
  // surah terunduh (termasuk Juz 30 yang selalu tersedia). Tiap surah muncul sekali.
  const grup = new Map();
  const sudahAda = new Set();
  const tambah = (juz, surah) => {
    if (!surah || sudahAda.has(surah.id)) return;
    sudahAda.add(surah.id);
    if (!grup.has(juz)) grup.set(juz, []);
    grup.get(juz).push(surah);
  };

  for (const surah of surahSiapDiJuz(juzUtama)) tambah(juzUtama, surah);

  const juzLain = new Set([30]);
  for (const id of new Set([...AppState.surahDiunduh, ...AppState.luar.keys()])) {
    if (isJuz30Surah(id)) continue;
    const entri = cariSurahKatalog(id);
    if (entri?.juz?.length) juzLain.add(entri.juz[0].juz);
  }
  for (const juz of [...juzLain]
    .filter((nomor) => nomor !== juzUtama)
    .sort((a, b) => a - b)) {
    for (const surah of surahSiapDiJuz(juz)) tambah(juz, surah);
  }

  // Surah aktif selalu ada di daftar (mis. surah lintas juz atau data lama).
  if (aktif && !sudahAda.has(aktif.id)) {
    const entri = isJuz30Surah(aktif.id) ? null : cariSurahKatalog(aktif.id);
    const juznya = isJuz30Surah(aktif.id) ? 30 : entri?.juz?.[0]?.juz ?? juzUtama;
    tambah(juznya, aktif);
  }

  dom.surahSelect.innerHTML = '';
  let jumlah = 0;
  for (const juz of [...grup.keys()].sort((a, b) => (a === juzUtama ? -1 : b === juzUtama ? 1 : a - b))) {
    const optgroup = document.createElement('optgroup');
    optgroup.label = `Juz ${juz}`;
    for (const surah of grup.get(juz)) {
      const option = document.createElement('option');
      option.value = surah.id;
      option.textContent = `${surah.nomor}. Surah ${surah.nama} (${surah.jumlahAyat} ayat)`;
      option.selected = surah.id === AppState.activeSurahId;
      optgroup.appendChild(option);
      jumlah += 1;
    }
    dom.surahSelect.appendChild(optgroup);
  }
  if (dom.datasetSource) {
    dom.datasetSource.textContent = `${jumlah} Surah`;
  }
}

// Cincin progres hafalan (dekoratif; angkanya sudah ditulis di baris meta).
// Memakai atribut SVG, bukan style inline, agar lolos CSP `style-src 'self'`.
/* Rak "Hafalanku": layar awal */
function ayatTertulis(surahId, nomor) {
  return (
    AppState.levelSelesai.includes(makeLevelKey(surahId, nomor)) ||
    getAyahProgress(surahId, nomor).status === 'hafal'
  );
}

/** Semua ayat sudah tertulis di halaman mushaf (termasuk yang perlu diulang). */
function semuaAyatTertulis(surah) {
  if (!surah || !Array.isArray(surah.ayat) || surah.ayat.length === 0) return false;
  return surah.ayat.every((item) => ayatTertulis(surah.id, item.nomor));
}

/** Surah yang ditawarkan tombol besar: yang terakhir dibuka, atau berikutnya bila sudah penuh. */
function surahLanjut() {
  const aktif = getCurrentSurah();
  const juz30 = AppState.dataset?.surah || [];
  const aktifJuz30 = juz30.find((s) => s.id === aktif?.id) || null;
  const belumPenuh = (s) => jumlahTertulis(s, ayatTertulis) < s.ayat.length;
  if (aktifJuz30 && belumPenuh(aktifJuz30)) return aktifJuz30;
  const urut = getOrderedPlayableSurahs();
  const posisi = aktifJuz30 ? urut.indexOf(aktifJuz30) : -1;
  return [...urut.slice(posisi + 1), ...urut.slice(0, posisi + 1)].find(belumPenuh) || urut[0] || aktif;
}

function indexUntukDibuka(surah) {
  const mulai = surah.id === AppState.activeSurahId ? AppState.activeAyahIndex : 0;
  return indexLanjut(surah, ayatTertulis, mulai);
}

async function bukaSurah(surah, { ayahIndex } = {}) {
  if (!surah) return;
  SFX.playTap();
  ringkasanSesi = '';
  if (!AppState.dataset?.byId?.has(surah.id)) {
    try {
      await muatSurahJelajah(surah.id);
    } catch {
      return;
    }
  }
  const data = AppState.luar.get(surah.id) || AppState.dataset?.byId?.get(surah.id);
  if (!data) return;
  const index = Number.isInteger(ayahIndex) ? ayahIndex : indexUntukDibuka(data);
  selectSurah(data.id, index);
  setActiveView('latihan');
}

/* ============================================================================
   Jelajah 30 Juz — katalog ringan, surah 1–77 dimuat saat dibuka
   ============================================================================ */

function isiPilihanJuz() {
  if (!dom.jelajahJuz || dom.jelajahJuz.options.length) return;
  for (let juz = 1; juz <= 30; juz += 1) {
    const option = document.createElement('option');
    option.value = String(juz);
    option.textContent = `Juz ${juz}`;
    dom.jelajahJuz.appendChild(option);
  }
  dom.jelajahJuz.value = String(AppState.jelajahJuz || 1);
}

function rentangJuz(entri, juz) {
  return entri.juz?.find((r) => r.juz === juz) || null;
}

function renderJelajah() {
  if (!dom.jelajahDaftar || !AppState.katalog) return;
  const juz = Number(dom.jelajahJuz?.value) || 1;
  AppState.jelajahJuz = juz;
  const daftar = AppState.katalog.surah
    .filter((s) => rentangJuz(s, juz))
    .sort((a, b) => (rentangJuz(a, juz).mulai - rentangJuz(b, juz).mulai) || (a.nomor - b.nomor));
  let totalAyat = 0;
  dom.jelajahDaftar.replaceChildren();
  dom.jelajahFeedback.hidden = true;

  if (!daftar.length) {
    const kosong = document.createElement('p');
    kosong.className = 'jelajah-kosong';
    kosong.textContent = 'Belum ada surah pada juz ini.';
    dom.jelajahDaftar.appendChild(kosong);
    if (dom.jelajahRingkas) dom.jelajahRingkas.textContent = `Juz ${juz}`;
    return;
  }

  for (const entri of daftar) {
    const rentang = rentangJuz(entri, juz);
    totalAyat += rentang.selesai - rentang.mulai + 1;
    const tombol = document.createElement('button');
    tombol.type = 'button';
    tombol.className = 'jelajah-surah';
    tombol.dataset.surah = entri.id;

    const nomor = document.createElement('span');
    nomor.className = 'jelajah-nomor tabular-nums';
    nomor.textContent = String(entri.nomor).padStart(3, '0');

    const isi = document.createElement('span');
    isi.className = 'jelajah-surah-isi';
    const nama = document.createElement('strong');
    nama.textContent = entri.nama;
    const arti = document.createElement('span');
    arti.className = 'jelajah-surah-arti';
    arti.textContent = `${entri.artiNama} · ${entri.golongan}`;
    isi.append(nama, arti);

    const status = document.createElement('span');
    status.className = 'jelajah-surah-meta';
    const penuh = rentang.mulai === 1 && rentang.selesai === entri.jumlahAyat;
    status.textContent = penuh
      ? `${entri.jumlahAyat} ayat`
      : `ayat ${rentang.mulai}–${rentang.selesai}`;
    if (AppState.luar.has(entri.id)) {
      status.textContent += ' · tersimpan';
    } else if (!entri.file) {
      status.textContent += ' · siap offline';
    } else if (entri.ukuran) {
      status.textContent += ` · ±${Math.max(1, Math.ceil(entri.ukuran / 1024))} KB`;
    } else {
      status.textContent += ' · muat';
    }

    tombol.append(nomor, isi, status);
    tombol.addEventListener('click', () => bukaSurahJelajah(entri, rentang.mulai, tombol));
    dom.jelajahDaftar.appendChild(tombol);
  }

  if (dom.jelajahRingkas) {
    dom.jelajahRingkas.textContent = `Juz ${juz} · ${totalAyat} ayat · ${daftar.length} surah`;
  }
}

function openJelajah() {
  if (!AppState.katalog || !dom.jelajahModal) return;
  isiPilihanJuz();
  renderJelajah();
  simpanFokusModal();
  dom.jelajahModal.hidden = false;
  dom.jelajahJuz?.focus();
}

function tutupJelajah() {
  if (!dom.jelajahModal || dom.jelajahModal.hidden) return;
  dom.jelajahModal.hidden = true;
  pulihkanFokusModal();
}

async function bukaSurahJelajah(entri, mulai, tombol) {
  if (!entri) return;
  if (tombol) {
    tombol.disabled = true;
    tombol.setAttribute('aria-busy', 'true');
  }
  if (dom.jelajahFeedback) {
    dom.jelajahFeedback.hidden = false;
    dom.jelajahFeedback.className = 'jelajah-feedback';
    dom.jelajahFeedback.textContent = `Menyiapkan Surah ${entri.nama}...`;
  }
  try {
    await muatSurahJelajah(entri.id);
    tutupJelajah();
    SFX.playTap();
    selectSurah(entri.id, Math.max(0, mulai - 1));
    setActiveView('latihan');
  } catch (error) {
    if (dom.jelajahFeedback) {
      dom.jelajahFeedback.hidden = false;
      dom.jelajahFeedback.className = 'jelajah-feedback is-error';
      dom.jelajahFeedback.textContent =
        error instanceof Error
          ? `Surah belum bisa dibuka: ${error.message}`
          : 'Surah belum bisa dibuka. Periksa koneksi internet lalu coba lagi.';
    }
  } finally {
    if (tombol) {
      tombol.disabled = false;
      tombol.removeAttribute('aria-busy');
    }
  }
}

/** Progres Juz 30 saja: hadiah latar dan ★ surah tidak terpengaruh latihan Jelajah. */
function progressJuz30() {
  const ids = new Set((AppState.dataset?.surah || []).map((s) => s.id));
  const hasil = {};
  for (const [surahId, peta] of Object.entries(AppState.progress || {})) {
    if (ids.has(surahId)) hasil[surahId] = peta;
  }
  return hasil;
}

/** Deretan bintang tujuh hari terakhir: satu bintang untuk tiap hari latihan. */
function renderBintangMinggu() {
  if (!dom.bintangMinggu) return;
  const today = hariIni();
  dom.bintangMinggu.replaceChildren(
    ...mingguan(AppState.progress, new Date(), 7, AppState.hariLatihan).map((hari) => {
      const li = document.createElement('li');
      li.className = 'bintang-hari';
      li.classList.toggle('is-terisi', hari.terisi);
      li.classList.toggle('is-hari-ini', hari.iniHari);
      li.setAttribute('aria-label', `${hari.nama}: ${hari.terisi ? 'ada latihan' : 'belum latihan'}`);
      li.title = `${hari.nama}, ${hari.tanggal}`;

      const ikon = document.createElement('span');
      ikon.className = 'bintang-ikon';
      ikon.setAttribute('aria-hidden', 'true');
      ikon.textContent = '★';

      const label = document.createElement('span');
      label.className = 'bintang-label';
      label.textContent = hari.nama;

      li.append(ikon, label);
      return li;
    })
  );
  if (dom.bintangBeruntun) {
    const beruntun = hariBeruntun(AppState.hariLatihan, today);
    dom.bintangBeruntun.hidden = beruntun < 2;
    dom.bintangBeruntun.textContent = beruntun >= 2 ? `${beruntun} hari berturut-turut` : '';
  }
}

function renderRakMushaf() {
  if (!AppState.dataset) return;
  const surahs = getOrderedPlayableSurahs();
  const jumlah = surahs.map((s) => jumlahTertulis(s, ayatTertulis));
  const totalAyatSelesai = jumlah.reduce((total, n) => total + n, 0);
  const penuh = surahs.filter((s, i) => jumlah[i] === s.ayat.length).length;
  const lanjut = surahLanjut();
  const pernahMulai = AppState.levelSelesai.length > 0 || Object.keys(AppState.progress).length > 0;

  dom.rakInfo.textContent = `${totalAyatSelesai} ayat selesai · ★ ${penuh}/${surahs.length} surah selesai`;
  renderBintangMinggu();
  dom.lanjutAjakan.textContent = pernahMulai ? 'Lanjutkan' : 'Mulai dari sini';
  dom.lanjutSurah.textContent = `${lanjut.nama} · Ayat ${lanjut.ayat[indexUntukDibuka(lanjut)].nomor}`;

  // Dampingi: beberapa buku saja, dan surah di tombol "Lanjutkan" selalu ikut tampil.
  const bisaDiringkas = AppState.presetAnak === 'dampingi' && surahs.length > BUKU_AWAL_DAMPINGI;
  let tampil = surahs;
  if (bisaDiringkas && !AppState.semuaSurahTampil) {
    tampil = surahs.slice(0, BUKU_AWAL_DAMPINGI);
    if (!tampil.includes(lanjut)) tampil = [lanjut, ...tampil.slice(0, -1)];
  }
  dom.btnSemuaSurah.hidden = !bisaDiringkas;
  dom.btnSemuaSurah.textContent = AppState.semuaSurahTampil ? 'Tampilkan lebih sedikit' : 'Semua surah';
  dom.btnSemuaSurah.setAttribute('aria-expanded', String(AppState.semuaSurahTampil));
  renderRak(dom.rakBuku, { surahs: tampil, tertulis: ayatTertulis, saatDipilih: bukaSurah });
  renderHomeJuz();
  renderProfilBeranda();
}

/* ---------------------------------------------------------------------------
   Profil anak (A10): kartu "Siapa yang latihan?" dan nama profil di Beranda
   --------------------------------------------------------------------------- */

let profilEditor = null; // { jenis: 'tambah' } | { jenis: 'ubah', id }
let profilKonfirmasiHapus = null; // id profil yang menunggu konfirmasi hapus

function pesanProfil(teks) {
  if (!dom.profilFeedback) return;
  dom.profilFeedback.textContent = teks || '';
  dom.profilFeedback.hidden = !teks;
}

function tombolProfil(teks, kelas, label, aksi) {
  const tombol = document.createElement('button');
  tombol.type = 'button';
  tombol.className = kelas;
  tombol.textContent = teks;
  if (label) tombol.setAttribute('aria-label', label);
  if (typeof aksi === 'function') tombol.addEventListener('click', aksi);
  return tombol;
}

/**
 * Ganti profil: simpan progres profil lama, hentikan audio, akhiri sesi
 * murajaah, lalu muat ulang aplikasi ke Beranda dengan profil baru.
 */
function gantiProfilAktif(id) {
  if (!id || profilAktif().id === id) return false;
  persistState();
  hentikanAudio();
  if (sesi) akhiriSesi({ pulihkan: false });
  if (!pilihProfil(id)) return false;
  window.location.reload();
  return true;
}

function formProfil(profil) {
  const form = document.createElement('form');
  form.className = 'profil-form';
  form.noValidate = true;

  const label = document.createElement('label');
  label.className = 'profil-form-label';
  label.setAttribute('for', 'profil-nama-input');
  label.textContent = profil ? `Nama baru untuk ${profil.nama}` : 'Nama anak baru';

  const input = document.createElement('input');
  input.type = 'text';
  input.id = 'profil-nama-input';
  input.className = 'profil-input';
  input.maxLength = 12;
  input.autocomplete = 'off';
  input.placeholder = 'Misalnya: Kakak';
  input.value = profil ? profil.nama : '';

  const aksi = document.createElement('div');
  aksi.className = 'profil-aksi';

  const simpan = tombolProfil('Simpan', 'profil-btn profil-btn-utama', null, null);
  simpan.type = 'submit';
  const batal = tombolProfil('Batal', 'profil-btn', null, () => {
    profilEditor = null;
    pesanProfil('');
    renderProfilCard();
  });
  aksi.append(simpan, batal);
  form.append(label, input, aksi);

  form.addEventListener('submit', (event) => {
    event.preventDefault();
    const nama = input.value.trim();
    const panjang = Array.from(nama).length;
    if (panjang < 1 || panjang > 12) {
      pesanProfil('Nama 1 sampai 12 huruf.');
      input.focus();
      return;
    }
    if (profil) {
      if (!ubahNamaProfil(profil.id, nama)) {
        pesanProfil('Nama 1 sampai 12 huruf.');
        input.focus();
        return;
      }
      pesanProfil(`Nama diganti jadi ${nama}.`);
    } else {
      if (!tambahProfil(nama)) {
        pesanProfil(
          daftarProfil().length >= MAKS_PROFIL
            ? `Paling banyak ${MAKS_PROFIL} anak.`
            : 'Nama 1 sampai 12 huruf.'
        );
        input.focus();
        return;
      }
      pesanProfil(`${nama} ditambahkan. Ketuk namanya untuk pindah ke ${nama}.`);
    }
    profilEditor = null;
    renderProfilCard();
    renderProfilBeranda();
  });

  return form;
}

function renderProfilCard() {
  if (!dom.profilDaftar) return;
  const daftar = daftarProfil();
  const aktif = profilAktif();
  dom.profilDaftar.replaceChildren();

  for (const profil of daftar) {
    const baris = document.createElement('div');
    baris.className = 'profil-baris';
    baris.dataset.profil = profil.id;

    if (profilEditor && profilEditor.jenis === 'ubah' && profilEditor.id === profil.id) {
      baris.appendChild(formProfil(profil));
      dom.profilDaftar.appendChild(baris);
      continue;
    }

    const sedangAktif = aktif.id === profil.id;
    const nama = document.createElement('button');
    nama.type = 'button';
    nama.className = `profil-nama${sedangAktif ? ' is-aktif' : ''}`;
    nama.setAttribute(
      'aria-label',
      sedangAktif ? `${profil.nama}, sedang aktif` : `Pindah ke profil ${profil.nama}`
    );
    if (sedangAktif) nama.setAttribute('aria-current', 'true');
    const teksNama = document.createElement('span');
    teksNama.className = 'profil-nama-teks';
    teksNama.textContent = profil.nama;
    nama.appendChild(teksNama);
    if (sedangAktif) {
      const tanda = document.createElement('span');
      tanda.className = 'profil-aktif-tanda';
      tanda.textContent = 'sedang aktif';
      nama.appendChild(tanda);
    }
    nama.addEventListener('click', () => {
      if (sedangAktif) return;
      pesanProfil('');
      gantiProfilAktif(profil.id);
    });
    baris.appendChild(nama);

    if (profilKonfirmasiHapus === profil.id) {
      const konfirmasi = document.createElement('div');
      konfirmasi.className = 'profil-konfirmasi';
      const tanya = document.createElement('p');
      tanya.className = 'profil-konfirmasi-teks';
      tanya.textContent = `Hapus ${profil.nama}? Progres latihan ${profil.nama} di HP ini ikut terhapus dan tidak bisa dikembalikan.`;
      const aksi = document.createElement('div');
      aksi.className = 'profil-aksi';
      aksi.append(
        tombolProfil(`Ya, hapus ${profil.nama}`, 'profil-btn profil-btn-hapus', null, () => {
          const ituAktif = profil.id === aktif.id;
          hapusProfilDenganData(profil.id);
          profilKonfirmasiHapus = null;
          profilEditor = null;
          if (ituAktif) {
            window.location.reload(); // profil yang sedang aktif dihapus: kembali ke "utama"
            return;
          }
          pesanProfil(`Profil ${profil.nama} dihapus.`);
          renderProfilCard();
          renderProfilBeranda();
        }),
        tombolProfil('Batal', 'profil-btn', `Batalkan hapus ${profil.nama}`, () => {
          profilKonfirmasiHapus = null;
          pesanProfil('');
          renderProfilCard();
        })
      );
      konfirmasi.append(tanya, aksi);
      baris.appendChild(konfirmasi);
    } else {
      const aksi = document.createElement('div');
      aksi.className = 'profil-aksi';
      aksi.appendChild(
        tombolProfil('Ganti nama', 'profil-btn', `Ganti nama ${profil.nama}`, () => {
          profilKonfirmasiHapus = null;
          profilEditor = { jenis: 'ubah', id: profil.id };
          pesanProfil('');
          renderProfilCard();
          const input = dom.profilDaftar.querySelector('.profil-input');
          if (input) input.focus();
        })
      );
      if (profil.id !== ID_UTAMA) {
        aksi.appendChild(
          tombolProfil('Hapus', 'profil-btn profil-btn-hapus', `Hapus profil ${profil.nama}`, () => {
            profilEditor = null;
            profilKonfirmasiHapus = profil.id;
            pesanProfil('');
            renderProfilCard();
          })
        );
      }
      baris.appendChild(aksi);
    }

    dom.profilDaftar.appendChild(baris);
  }

  if (profilEditor && profilEditor.jenis === 'tambah') {
    const wadah = document.createElement('div');
    wadah.className = 'profil-baris';
    wadah.appendChild(formProfil(null));
    dom.profilDaftar.appendChild(wadah);
  }

  if (dom.btnTambahProfil) {
    const penuh = daftar.length >= MAKS_PROFIL;
    dom.btnTambahProfil.disabled = penuh || Boolean(profilEditor);
    dom.btnTambahProfil.title = penuh ? `Paling banyak ${MAKS_PROFIL} anak` : '';
  }
}

/** Di Beranda, nama profil aktif jadi tombol kecil hanya bila profil lebih dari satu. */
function renderProfilBeranda() {
  if (!dom.btnProfilBeranda) return;
  const daftar = daftarProfil();
  if (daftar.length <= 1) {
    dom.btnProfilBeranda.hidden = true;
    dom.btnProfilBeranda.textContent = '';
    dom.btnProfilBeranda.removeAttribute('aria-label');
    return;
  }
  const aktif = profilAktif();
  dom.btnProfilBeranda.hidden = false;
  dom.btnProfilBeranda.textContent = aktif.nama;
  dom.btnProfilBeranda.setAttribute('aria-label', `Profil anak: ${aktif.nama}. Ganti anak`);
}

function bukaKartuProfil() {
  setActiveView('daftar');
  if (dom.kartuProfil && typeof dom.kartuProfil.scrollIntoView === 'function') {
    dom.kartuProfil.scrollIntoView({ block: 'center' });
  }
  const nama = dom.profilDaftar ? dom.profilDaftar.querySelector('.profil-nama') : null;
  if (nama) nama.focus();
}

function pasangProfilEvents() {
  if (dom.btnTambahProfil) {
    dom.btnTambahProfil.addEventListener('click', () => {
      if (daftarProfil().length >= MAKS_PROFIL) return;
      profilKonfirmasiHapus = null;
      profilEditor = { jenis: 'tambah' };
      pesanProfil('');
      renderProfilCard();
      const input = dom.profilDaftar ? dom.profilDaftar.querySelector('.profil-input') : null;
      if (input) {
        input.scrollIntoView({ block: 'center' });
        input.focus();
      }
    });
  }
  if (dom.btnProfilBeranda) {
    dom.btnProfilBeranda.addEventListener('click', bukaKartuProfil);
  }
}

/* ---------------------------------------------------------------------------
   Beranda: barisan Juz + daftar surah per Juz
   --------------------------------------------------------------------------- */

function surahDiJuz(juz) {
  const daftar = AppState.katalog?.surah || [];
  return daftar
    .filter((entri) => rentangJuz(entri, juz))
    .sort(
      (a, b) =>
        rentangJuz(a, juz).mulai - rentangJuz(b, juz).mulai || a.nomor - b.nomor
    );
}

function totalAyatJuz(daftar, juz) {
  return daftar.reduce((total, entri) => {
    const rentang = rentangJuz(entri, juz);
    return total + (rentang ? rentang.selesai - rentang.mulai + 1 : 0);
  }, 0);
}

function daftarJuzBeranda() {
  const set = new Set([30]);
  for (const id of AppState.surahDiunduh) {
    for (const rentang of cariSurahKatalog(id)?.juz || []) set.add(rentang.juz);
  }
  return [30, ...Array.from(set).filter((juz) => juz !== 30).sort((a, b) => a - b)];
}

/** Ayat tujuan tombol Beranda: sama persis dengan ayat yang dibuka bukaLatihanCepat(). */
function targetBeranda() {
  const target = AppState.ayatTerakhir;
  const id = typeof target?.surahId === 'string' && target.surahId ? target.surahId : 'an-nas';
  const surah = AppState.luar.get(id) || AppState.dataset?.byId?.get(id) || cariSurahKatalog(id);
  const nama = surah?.nama || 'An-Nas';
  let index = 0;
  if (Number.isInteger(target?.index) && target.index >= 0) index = target.index;
  if (Array.isArray(surah?.ayat)) {
    if (index >= surah.ayat.length) index = 0;
    return { nama, nomor: surah.ayat[index]?.nomor ?? index + 1 };
  }
  if (Number.isInteger(target?.nomor) && target.nomor >= 1) return { nama, nomor: target.nomor };
  return { nama, nomor: index + 1 };
}

/** Tulis nama surah + ayat tujuan di tombol Dengar, Susun, Uji di Beranda. */
function renderHomeLatihanTargets() {
  if (!dom.btnHomeLatihan?.length) return;
  const { nama, nomor } = targetBeranda();
  const teks = `${nama} · Ayat ${nomor}`;
  dom.btnHomeLatihan.forEach((btn) => {
    const target = btn.querySelector('.btn-home-latihan-target');
    if (target) target.textContent = teks;
    const aksi = btn.querySelector('.btn-home-latihan-aksi')?.textContent || btn.textContent.trim();
    btn.setAttribute('aria-label', `${aksi} ${nama} ayat ${nomor}`);
  });
}

function renderHomeJuz() {
  if (!dom.homeJuzDaftar) return;
  renderHomeLatihanTargets();
  const daftarJuz = daftarJuzBeranda();

  dom.homeJuzDaftar.replaceChildren(
    ...daftarJuz.map((juz) => {
      const surahJuz = surahDiJuz(juz);
      const total = juz === 30 ? (AppState.dataset?.surah?.length || surahJuz.length) : surahJuz.length;
      const tersimpan =
        juz === 30
          ? total
          : surahJuz.filter(
              (s) => AppState.luar.has(s.id) || AppState.surahDiunduh.includes(s.id)
            ).length;

      const tombol = document.createElement('button');
      const aktif = juz === AppState.juzAktif;
      tombol.type = 'button';
      tombol.className = 'juz-kartu';
      tombol.dataset.juz = String(juz);
      if (juz === 30) tombol.classList.add('is-utama');
      tombol.classList.toggle('is-aktif', aktif);
      tombol.setAttribute('aria-expanded', String(aktif));
      tombol.setAttribute(
        'aria-label',
        `${aktif ? 'Tutup' : 'Buka'} Juz ${juz}, ${
          juz === 30 ? `${total} surah` : `${tersimpan} dari ${total} surah tersimpan`
        }`
      );

      const kepala = document.createElement('span');
      kepala.className = 'juz-kartu-kepala';
      const label = document.createElement('span');
      label.className = 'juz-kartu-label';
      label.textContent = 'Juz';
      const panah = document.createElement('span');
      panah.className = 'juz-kartu-panah';
      panah.setAttribute('aria-hidden', 'true');
      panah.textContent = '→';
      kepala.append(label, panah);

      const angka = document.createElement('span');
      angka.className = 'juz-kartu-angka tabular-nums';
      angka.textContent = String(juz);

      const meta = document.createElement('span');
      meta.className = 'juz-kartu-meta';
      meta.textContent =
        juz === 30 ? `${total} surah` : `${tersimpan}/${total} surah`;

      tombol.append(kepala, angka, meta);
      tombol.addEventListener('click', () => bukaJuz(juz));
      return tombol;
    })
  );

  if (dom.homeJuzInfo) {
    dom.homeJuzInfo.textContent =
      daftarJuz.length === 1 ? 'Juz 30 siap dipakai' : `${daftarJuz.length} Juz siap dipakai`;
  }
}

function bukaJuz(juz) {
  SFX.playTap();
  const target = Number(juz) || 30;
  AppState.juzAktif = AppState.juzAktif === target ? null : target;
  renderSurahSelector();
  renderRakMushaf();
  renderJuz();
}

function renderJuz() {
  if (!dom.juzInline) return;
  const juz = Number(AppState.juzAktif);

  if (!juz) {
    dom.juzInline.hidden = true;
    return;
  }

  dom.juzInline.hidden = false;
  dom.juzJudul.textContent = `Juz ${juz}`;
  if (dom.juzFeedback) {
    dom.juzFeedback.hidden = true;
    dom.juzFeedback.textContent = '';
  }

  if (juz === 30) {
    const surahs = getOrderedPlayableSurahs();
    dom.rakBuku.hidden = false;
    dom.btnSemuaSurah.hidden = !(
      AppState.presetAnak === 'dampingi' && surahs.length > BUKU_AWAL_DAMPINGI
    );
    if (dom.juzInfo) {
      dom.juzInfo.textContent = `${surahs.length} surah · ${surahs.reduce(
        (total, surah) => total + surah.ayat.length,
        0
      )} ayat`;
    }
    return;
  }

  const daftar = surahDiJuz(juz);
  dom.rakBuku.hidden = false;
  dom.btnSemuaSurah.hidden = true;
  if (dom.juzInfo) {
    dom.juzInfo.textContent = `${daftar.length} surah · ${totalAyatJuz(daftar, juz)} ayat`;
  }
  renderBukuJuz(dom.rakBuku, daftar, juz);
}

function renderBukuJuz(wadah, daftar, juz) {
  if (!daftar.length) {
    const kosong = document.createElement('p');
    kosong.className = 'jelajah-kosong';
    kosong.textContent = 'Belum ada surah pada juz ini.';
    wadah.replaceChildren(kosong);
    return;
  }

  wadah.replaceChildren(
    ...daftar.map((entri) => {
      const rentang = rentangJuz(entri, juz);
      const totalAyat = Number(entri.jumlahAyat) || 0;
      let hafal = 0;
      for (let nomor = 1; nomor <= totalAyat; nomor += 1) {
        if (ayatTertulis(entri.id, nomor)) hafal += 1;
      }
      const penuh = totalAyat > 0 && hafal === totalAyat;
      const adaProgres = hafal > 0;
      const tersimpan =
        AppState.luar.has(entri.id) || AppState.surahDiunduh.includes(entri.id);
      const status = tersimpan
        ? 'Tersimpan'
        : entri.file
          ? 'Unduh'
          : 'Siap offline';

      const tombol = document.createElement('button');
      tombol.type = 'button';
      tombol.className = 'buku buku-jelajah';
      tombol.dataset.surah = entri.id;
      tombol.classList.toggle('is-penuh', penuh);
      const labelProgres = penuh ? 'sudah penuh' : `${hafal} dari ${totalAyat} ayat hafal`;
      tombol.setAttribute(
        'aria-label',
        `Surah ${entri.nama}, ${
          adaProgres ? labelProgres : `ayat ${rentang.mulai}–${rentang.selesai}, ${status}`
        }`
      );

      const sampul = document.createElement('span');
      sampul.className = 'buku-sampul';
      if (adaProgres) {
        const isi = document.createElement('span');
        isi.className = 'buku-isi';
        isi.style.height = `${(hafal / totalAyat) * 100}%`;
        sampul.appendChild(isi);
      }
      const arab = document.createElement('span');
      arab.className = 'buku-arab';
      arab.lang = 'ar';
      arab.dir = 'rtl';
      arab.textContent = entri.namaArab;
      sampul.appendChild(arab);

      const nama = document.createElement('span');
      nama.className = 'buku-nama';
      nama.textContent = entri.nama;

      const jumlah = document.createElement('span');
      jumlah.className = 'buku-jumlah';
      jumlah.textContent = adaProgres
        ? penuh
          ? '★ Penuh'
          : `${hafal}/${totalAyat}`
        : `${rentang.mulai}–${rentang.selesai} · ${status}`;

      tombol.append(sampul, nama, jumlah);
      tombol.addEventListener('click', () =>
        bukaSurahJuz(entri, rentang.mulai, tombol)
      );
      return tombol;
    })
  );
}

async function bukaSurahJuz(entri, mulai, tombol) {
  if (!entri) return;
  if (tombol) {
    tombol.disabled = true;
    tombol.setAttribute('aria-busy', 'true');
  }
  if (dom.juzFeedback) {
    dom.juzFeedback.hidden = false;
    dom.juzFeedback.className = 'jelajah-feedback';
    dom.juzFeedback.textContent = `Menyiapkan Surah ${entri.nama}...`;
  }
  try {
    await muatSurahJelajah(entri.id);
    SFX.playTap();
    selectSurah(entri.id, Math.max(0, mulai - 1));
    setActiveView('latihan');
  } catch (error) {
    if (dom.juzFeedback) {
      dom.juzFeedback.hidden = false;
      dom.juzFeedback.className = 'jelajah-feedback is-error';
      dom.juzFeedback.textContent =
        error instanceof Error
          ? `Surah belum bisa dibuka: ${error.message}`
          : 'Surah belum bisa dibuka. Periksa koneksi internet lalu coba lagi.';
    }
  } finally {
    if (tombol) {
      tombol.disabled = false;
      tombol.removeAttribute('aria-busy');
    }
  }
}

/** Kilau kecil yang beterbangan saat selebrasi; murni hiasan. */
function isiKilauCelebration() {
  if (!dom.celebrationSparkles) return;
  const warna = ['var(--sun-bright)', 'var(--sky)', 'var(--coral)'];
  dom.celebrationSparkles.replaceChildren(
    ...Array.from({ length: 10 }, (_, i) => {
      const kilau = document.createElement('span');
      kilau.className = 'celebration-kilau';
      kilau.style.setProperty('--x', `${6 + Math.round(Math.random() * 88)}%`);
      kilau.style.setProperty('--dx', `${Math.round(Math.random() * 48 - 24)}px`);
      kilau.style.setProperty('--delay', `${Math.round(Math.random() * 180)}ms`);
      kilau.style.setProperty('--dur', `${760 + Math.round(Math.random() * 420)}ms`);
      kilau.style.setProperty('--warna', warna[i % warna.length]);
      return kilau;
    })
  );
}

function openCelebrationModal(surah) {
  if (!dom.celebrationModal || !surah) return;
  hentikanAudio();
  isiKilauCelebration();
  const nextSurah = getNextSurahUntuk(surah);

  if (dom.celebrationDesc) {
    dom.celebrationDesc.textContent = `Surah ${surah.nama} (${surah.jumlahAyat} ayat) berhasil kamu selesaikan! Terus semangat menjaga hafalan Al-Qur'an.`;
  }
  if (dom.celebrationMeta) {
    dom.celebrationMeta.textContent = nextSurah
      ? `Total skor: ${AppState.skor} · Berikutnya: Surah ${nextSurah.nama}`
      : `Total skor: ${AppState.skor}`;
  }
  if (dom.btnCelebrationNext) {
    dom.btnCelebrationNext.hidden = !nextSurah;
  }

  simpanFokusModal();
  dom.celebrationModal.hidden = false;
  (nextSurah ? dom.btnCelebrationNext : dom.btnCelebrationRepeat)?.focus();
}

function closeCelebrationModal() {
  if (!dom.celebrationModal) return;
  dom.celebrationModal.hidden = true;
  pulihkanFokusModal();
  if (toastLatarTertunda.length) {
    const tertunda = toastLatarTertunda;
    toastLatarTertunda = [];
    setTimeout(() => tampilkanToastLatar(tertunda), 350);
  }
}

function isiSlidePengenalan(slide) {
  if (slide.jenis !== 'preset') return slide;
  return slide.pilihan[AppState.presetAnak === 'mandiri' ? 'mandiri' : 'dampingi'];
}

function renderPengenalan() {
  const total = PENGENALAN_SLIDES.length;
  const slide = PENGENALAN_SLIDES[langkahPengenalan];
  if (!slide) return;
  const isi = isiSlidePengenalan(slide);
  const diPilihan = slide.jenis === 'pilihan';

  if (dom.pengenalanIkon) {
    dom.pengenalanIkon.innerHTML = PENGENALAN_IKON[slide.ikon] || '';
  }
  if (dom.pengenalanJudul) dom.pengenalanJudul.textContent = isi.judul;
  if (dom.pengenalanTeks) dom.pengenalanTeks.textContent = isi.teks;
  if (dom.pengenalanLangkah) {
    dom.pengenalanLangkah.textContent = `Langkah ${langkahPengenalan + 1} dari ${total}`;
  }
  dom.pengenalanTitik.forEach((titik, i) => {
    titik.classList.toggle('is-aktif', i === langkahPengenalan);
  });
  if (dom.pengenalanPilihan) {
    dom.pengenalanPilihan.hidden = !diPilihan;
  }
  dom.pengenalanPilihanButtons.forEach((btn) => {
    btn.setAttribute('aria-pressed', String(btn.dataset.preset === AppState.presetAnak));
  });
  if (dom.btnPengenalanKembali) {
    dom.btnPengenalanKembali.hidden = langkahPengenalan === 0;
  }
  if (dom.btnPengenalanLanjut) {
    dom.btnPengenalanLanjut.hidden = diPilihan;
    dom.btnPengenalanLanjut.textContent =
      langkahPengenalan === total - 1 ? 'Mulai' : 'Lanjut';
  }
}

/** Fokus awal tiap kartu panduan: pilihan pengguna di kartu pertama, tombol Lanjut di kartu lain. */
function fokusPengenalan() {
  if (langkahPengenalan === 0 && dom.pengenalanPilihan && !dom.pengenalanPilihan.hidden) {
    const terpilih = dom.pengenalanPilihan.querySelector(
      '.pengenalan-pilihan-btn[aria-pressed="true"]'
    );
    (terpilih || dom.pengenalanPilihan.querySelector('.pengenalan-pilihan-btn'))?.focus();
    return;
  }
  dom.btnPengenalanLanjut?.focus();
}

function openPengenalan() {
  if (!dom.pengenalanModal) return;
  langkahPengenalan = 0;
  renderPengenalan();
  simpanFokusModal();
  dom.pengenalanModal.hidden = false;
  fokusPengenalan();
}

function tutupPengenalan() {
  if (!dom.pengenalanModal || dom.pengenalanModal.hidden) return;
  dom.pengenalanModal.hidden = true;
  if (!AppState.pengenalanSelesai) {
    AppState.pengenalanSelesai = true;
    persistState();
  }
  pulihkanFokusModal();
}

function renderSurahProgress() {
  const surah = getCurrentSurah();
  const ayah = getCurrentAyah();
  if (!surah || !ayah) return;

  dom.surahTitle.textContent = `Surah ${surah.nama}`;
  dom.surahMeta.textContent = `${surah.jumlahAyat} Ayat · ${surah.artiNama}`;
  dom.surahArabicName.textContent = `سُورَةُ ${surah.namaArab}`;

  let hafalCount = 0;
  for (const item of surah.ayat) {
    if (getAyahProgress(surah.id, item.nomor).status === 'hafal') {
      hafalCount += 1;
    }
  }

  const total = surah.ayat.length;
  const pct = total > 0 ? Math.round((hafalCount / total) * 100) : 0;

  dom.progressSummary.textContent = `${hafalCount} / ${total} hafal (${pct}%)`;
  dom.progressBar.setAttribute('aria-valuemax', String(total));
  dom.progressBar.setAttribute('aria-valuenow', String(hafalCount));
  dom.progressFill.style.width = `${pct}%`;
}

const tajweedHosts = new WeakMap();
let tajweedRefreshQueued = false;

function scheduleTajweedRefresh() {
  if (!HIGHLIGHT_SUPPORTED || tajweedRefreshQueued) return;
  tajweedRefreshQueued = true;
  // Microtask, bukan requestAnimationFrame: tetap jalan di tab latar/headless.
  queueMicrotask(() => {
    tajweedRefreshQueued = false;
    refreshTajweedHighlights();
  });
}

function refreshTajweedHighlights() {
  if (!HIGHLIGHT_SUPPORTED) return;
  CSS.highlights.clear();
  if (!AppState.tajwidColors) return;

  const byClass = new Map();
  for (const rule of TAJWEED_RULES) {
    const highlight = new Highlight();
    byClass.set(rule.class, highlight);
    CSS.highlights.set(`tj-${rule.class}`, highlight);
  }

  for (const el of document.querySelectorAll('.tj-host')) {
    if (el.closest('.is-concealed')) continue;
    const info = tajweedHosts.get(el);
    if (!info) continue;
    const node = el.firstChild;
    if (!node || node.nodeType !== Node.TEXT_NODE || node.data.length !== info.text.length) continue;
    for (const run of clippedRuns(info.text, info.start, info.annotations)) {
      const highlight = byClass.get(run.className);
      if (!highlight) continue;
      const range = new Range();
      range.setStart(node, run.from);
      range.setEnd(node, run.to);
      highlight.add(range);
    }
  }
}

/**
 * Tulis teks Arab tanpa memecah kata. Pewarnaan diberikan lewat CSS Custom
 * Highlight API agar sambungan huruf dan posisi harakat tidak berubah. Hanya
 * browser lama (tanpa Highlight API) yang memakai fallback satu warna per
 * potongan.
 */
function renderArabicWithTajweed(el, text, start, ayah) {
  const annotations = ayah && Array.isArray(ayah.tajwid) ? ayah.tajwid : null;
  el.classList.remove('tj-host');
  tajweedHosts.delete(el);

  if (!annotations || annotations.length === 0) {
    el.textContent = text;
    return;
  }

  if (!HIGHLIGHT_SUPPORTED) {
    el.textContent = text;
    if (!AppState.tajwidColors) return;
    const className = dominantClass(text, start, annotations);
    if (!className) return;
    el.textContent = '';
    const span = document.createElement('span');
    span.className = `tj tj-${className}`;
    span.textContent = text;
    el.appendChild(span);
    return;
  }

  el.textContent = text;
  el.classList.add('tj-host');
  tajweedHosts.set(el, { text, start, annotations });
  scheduleTajweedRefresh();
}

function renderTajwidLegend() {
  if (!dom.tajwidLegendList) return;
  dom.tajwidLegendList.textContent = '';
  for (const rule of TAJWEED_RULES) {
    const item = document.createElement('li');
    const swatch = document.createElement('span');
    swatch.className = `tj-swatch tj-${rule.class}`;
    swatch.setAttribute('aria-hidden', 'true');
    const text = document.createElement('span');
    const name = document.createElement('strong');
    name.textContent = rule.label;
    const hint = document.createElement('span');
    hint.textContent = ` — ${rule.hint}`;
    text.append(name, hint);
    item.append(swatch, text);
    dom.tajwidLegendList.appendChild(item);
  }
}

function renderSusunGameplay(surah, ayah) {
  const {
    placedCount,
    lives,
    status,
    options,
    feedbackText,
    feedbackType,
    wrongOptionId,
    periksa,
    placedIds,
    dicek,
    salahIds,
  } = AppState.game;
  const totalChunks = ayah.potongan.length;
  dom.susunStage.dataset.status = status;
  dom.btnRestartLevel.hidden = placedCount === 0 && lives === MAX_LIVES;

  // Indikator Nyawa / Hati
  dom.livesIndicator.hidden = false;
  dom.livesIndicator.setAttribute('aria-label', `Sisa nyawa ${lives} dari ${MAX_LIVES}`);
  dom.livesText.textContent = `${lives}/${MAX_LIVES}`;
  dom.livesHearts.innerHTML = '';
  for (let i = 0; i < MAX_LIVES; i++) {
    dom.livesHearts.appendChild(createHeartSvg(i < lives));
  }

  // Baris Ayat yang Belum Lengkap
  dom.assemblyStep.textContent = `${placedCount} / ${totalChunks} potongan`;
  dom.assemblyLine.innerHTML = '';

  for (let i = 0; i < totalChunks; i++) {
    if (periksa ? Boolean(placedIds[i]) : i < placedCount) {
      if (periksa) {
        // MP-12: kata terpasang bisa diketuk untuk dilepas; yang salah ditandai.
        const id = placedIds[i];
        const opt = options.find((o) => o.id === id);
        const salah = salahIds.includes(id);
        const tombol = document.createElement('button');
        tombol.type = 'button';
        tombol.className = `placed-word placed-word-lepas${salah ? ' is-salah' : ''}`;
        tombol.dataset.optionId = id;
        tombol.textContent = opt ? opt.arab : ayah.potongan[i].arab;
        tombol.setAttribute(
          'aria-label',
          `${salah ? 'Kata belum tepat' : 'Kata terpasang'}: ${
            opt ? opt.arab : ayah.potongan[i].arab
          }. Ketuk untuk melepas.`
        );
        tombol.addEventListener('click', () => lepasKataSusun(id));
        dom.assemblyLine.appendChild(tombol);
        continue;
      }
      const span = document.createElement('span');
      span.className = 'placed-word';
      renderArabicWithTajweed(span, ayah.potongan[i].arab, ayah.potongan[i].start, ayah);
      dom.assemblyLine.appendChild(span);
    } else {
      const slot = document.createElement('span');
      slot.className = 'slot-blank';
      if ((periksa ? placedIds.indexOf(null) : i) === i && status === 'playing') {
        slot.classList.add('is-current-slot');
        slot.textContent = `Kata ${i + 1}`;
      } else {
        slot.textContent = '•••';
      }
      dom.assemblyLine.appendChild(slot);
    }
  }

  const endMark = document.createElement('span');
  endMark.className = 'ayah-end-mark';
  endMark.setAttribute('aria-label', `Akhir ayat ${ayah.nomor}`);
  endMark.textContent = `﴿${toArabicNumeral(ayah.nomor)}﴾`;
  dom.assemblyLine.appendChild(endMark);

  // Umpan Balik Jawaban
  dom.gameFeedback.className = 'game-feedback';
  if (feedbackType === 'correct') dom.gameFeedback.classList.add('is-correct');
  if (feedbackType === 'wrong') dom.gameFeedback.classList.add('is-wrong');
  if (feedbackType === 'complete') dom.gameFeedback.classList.add('is-complete');
  dom.gameFeedbackText.textContent = feedbackText;

  // Bank Opsi Kata Acak di Bagian Bawah
  dom.optionsBank.innerHTML = '';
  const showOptions = status === 'playing';
  dom.optionsSection.hidden = !showOptions;
  // Dihitung dari semua pilihan (bukan yang tersisa) agar baris ini tidak hilang-timbul dan menggeser kata.
  const jumlahPengecoh = options.filter((opt) => opt.isDistractor).length;
  dom.susunPengecoh.hidden = jumlahPengecoh === 0;
  dom.susunPengecoh.textContent = jumlahPengecoh
    ? `Awas, ada ${jumlahPengecoh} kata dari ayat lain.`
    : '';

  if (showOptions) {
    options.forEach((opt) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'option-word-btn';
      btn.textContent = opt.arab;
      if (opt.used) {
        // Tempatnya dipertahankan (tak terlihat) agar kata lain tidak bergeser ke bawah jari.
        btn.disabled = true;
        btn.classList.add('is-used');
        dom.optionsBank.appendChild(btn);
        return;
      }
      btn.setAttribute('aria-label', `Pilih potongan kata: ${opt.arab}`);

      if (wrongOptionId === opt.id) {
        // Salah: redupkan dan kunci; tetap di tempat agar kata lain tidak bergeser.
        btn.classList.add('is-wrong-flash', 'is-redup');
        btn.disabled = true;
      }

      btn.addEventListener('pointerdown', () => {
        if (!btn.disabled) {
          SFX.playTap();
        }
      });
      btn.addEventListener('click', () => handleGameOptionTap(opt.id));
      dom.optionsBank.appendChild(btn);
    });
  }

  // MP-12: tombol "Periksa" muncul setelah semua kata dipilih, belum diperiksa.
  if (dom.btnGamePeriksa) {
    dom.btnGamePeriksa.hidden = !(
      periksa &&
      status === 'playing' &&
      placedCount >= totalChunks &&
      !dicek
    );
  }

  // Tombol Aksi Saat Selesai atau Nyawa Habis
  const hasOutcome = status === 'won' || status === 'failed';
  dom.gameOutcomeBar.hidden = !hasOutcome;

  if (status === 'failed') {
    dom.btnGameRetry.textContent = 'Coba Lagi';
    dom.btnGamePeek.textContent = 'Baca Ayat';
    dom.btnGamePeek.disabled = false;
  } else if (status === 'won') {
    const hasNext = AppState.activeAyahIndex < surah.ayat.length - 1;
    dom.btnGameRetry.textContent = 'Ulangi ayat';
    dom.btnGamePeek.textContent = hasNext
      ? 'Lanjut'
      : 'Selesai';
    dom.btnGamePeek.disabled = false;
  }
}

function renderChunksAndHint(ayah) {
  renderBarSesi();
  dom.chunksContainer.innerHTML = '';

  const isUjiHidden = AppState.mode === 'uji' && !AppState.isUjiRevealed;
  dom.chunksContainer.hidden = isUjiHidden;
  dom.ujiCover.hidden = !isUjiHidden;
  dom.ujiAyahNum.textContent = String(ayah.nomor);

  dom.clozeControls.hidden = AppState.mode !== 'potongan';

  if (isUjiHidden) {
    dom.chunkHint.textContent =
      'Mode Uji Ayat aktif. Gunakan terjemahan di bawah sebagai petunjuk jika diperlukan.';
    return;
  }

  ayah.potongan.forEach((item, index) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'chunk-btn';
    renderArabicWithTajweed(btn, item.arab, item.start, ayah);

    const isConcealed =
      AppState.mode === 'potongan' &&
      AppState.concealedChunkIndices.has(index) &&
      !AppState.revealedClozeIndices.has(index);

    const isRevealedCloze =
      AppState.mode === 'potongan' &&
      AppState.concealedChunkIndices.has(index) &&
      AppState.revealedClozeIndices.has(index);

    if (isConcealed) {
      btn.classList.add('is-concealed');
      btn.setAttribute('aria-label', `Potongan ke-${index + 1} disembunyikan. Ketuk untuk membuka.`);
    } else {
      btn.setAttribute('aria-label', `${item.arab}: ${item.arti}`);
    }

    if (isRevealedCloze) {
      btn.classList.add('is-revealed-cloze');
    }

    if (AppState.selectedChunkIndex === index && !isConcealed) {
      btn.classList.add('is-selected');
    }

    btn.addEventListener('click', () => handleChunkTap(index));
    dom.chunksContainer.appendChild(btn);
  });

  const endMark = document.createElement('span');
  endMark.className = 'ayah-end-mark';
  endMark.setAttribute('aria-label', `Akhir ayat ${ayah.nomor}`);
  endMark.textContent = `﴿${toArabicNumeral(ayah.nomor)}﴾`;
  dom.chunksContainer.appendChild(endMark);

  if (
    AppState.selectedChunkIndex !== null &&
    ayah.potongan[AppState.selectedChunkIndex]
  ) {
    const selected = ayah.potongan[AppState.selectedChunkIndex];
    dom.chunkHint.innerHTML = '';
    const arabSpan = document.createElement('span');
    arabSpan.className = 'chunk-hint-arab';
    arabSpan.setAttribute('dir', 'rtl');
    arabSpan.setAttribute('lang', 'ar');
    renderArabicWithTajweed(arabSpan, selected.arab, selected.start, ayah);

    const meaningStrong = document.createElement('strong');
    meaningStrong.textContent = selected.arti;

    dom.chunkHint.append(arabSpan, meaningStrong);
  } else if (AppState.mode === 'potongan') {
    const hiddenLeft =
      AppState.concealedChunkIndices.size - AppState.revealedClozeIndices.size;
    dom.chunkHint.textContent =
      hiddenLeft > 0
        ? `${hiddenLeft} potongan masih disembunyikan. Ketuk kotak bertitik untuk membuka.`
        : 'Semua potongan ayat telah terbuka. Ketuk Acak Sembunyi untuk menguji ulang.';
  } else if (AppState.mode === 'uji') {
    dom.chunkHint.textContent =
      'Ayat ditampilkan. Bandingkan dengan hafalan Anda lalu tandai status di bawah.';
  } else {
    dom.chunkHint.textContent =
      'Ketuk potongan ayat Arab di atas untuk melihat artinya per potongan.';
  }
}

/* Bintang capaian di samping poin: 5 bintang, terisi sesuai persentase ayat. */
function renderBintangCapaian(surah, jumlah) {
  if (!dom.halamanBintang) return;
  // Bintang capaian hanya untuk Juz 30; Jelajah 30 Juz tidak memakai hadiah.
  dom.halamanBintang.hidden = !isJuz30Surah(surah.id);
  if (!isJuz30Surah(surah.id)) {
    dom.halamanBintang.replaceChildren();
    dom.halamanBintang.removeAttribute('aria-label');
    return;
  }
  const terisi = bintangCapaian(jumlah, surah.ayat.length);
  dom.halamanBintang.replaceChildren(
    ...Array.from({ length: 5 }, (_, i) => {
      const bintang = document.createElement('span');
      bintang.className = i < terisi ? 'bintang-capaian is-terisi' : 'bintang-capaian';
      bintang.textContent = '★';
      bintang.setAttribute('aria-hidden', 'true');
      return bintang;
    })
  );
  dom.halamanBintang.setAttribute(
    'aria-label',
    `Capaian ${surah.nama}: ${terisi} dari 5 bintang`
  );
}

/* Halaman mushaf di mode Susun: ayat yang selesai disusun "ditulis" di sini. */
function renderHalaman(surah) {
  const tertulis = (nomor) => ayatTertulis(surah.id, nomor);
  const jumlah = jumlahTertulis(surah, ayatTertulis);
  const penuh = jumlah === surah.ayat.length;

  dom.halamanJudulLatin.textContent = surah.nama;
  dom.halamanJudulArab.textContent = `سُورَةُ ${surah.namaArab}`;
  dom.halamanJudulArti.textContent = surah.artiNama;
  dom.halaman.setAttribute('aria-label', `Halaman Surah ${surah.nama}`);
  dom.halamanBismillah.hidden = !surah.bismillah;
  dom.halamanBismillah.textContent = surah.bismillah || '';
  dom.halaman.classList.toggle('is-penuh', penuh);
  dom.halamanInfo.textContent = penuh
    ? `${surah.nama} selesai ditulis · ${AppState.skor} poin`
    : `${surah.nama} · ${jumlah}/${surah.ayat.length} ayat · ${AppState.skor} poin`;
  renderBintangCapaian(surah, jumlah);

  renderIsiHalaman(dom.halamanIsi, {
    surah,
    tertulis,
    indexAktif: AppState.activeAyahIndex,
    angka: toArabicNumeral,
    tulisTeks: (el, ayat) => renderArabicWithTajweed(el, ayat.arab, 0, ayat),
  });
  gulirKeAyatAktif(dom.halamanGulir);
}

/* Audio qari per ayat. Berkas audio disimpan di Cache API terpisah:
   Juz 30 diunduh sekali sebagai paket; surah 1–77 diunduh per surah. */
let statusAudio = 'siap'; // 'siap' | 'memutar' | 'selesai' | 'gagal'
let putaranAudio = 0; // membedakan play() yang masih berlaku dari yang sudah dihentikan
const PILIHAN_ULANG = [1, 3, 5, 10, 0]; // 0 = Terus
let ulangTotal = 1;
let ulangKe = 1;
let jedaUlangTimer = null;
let cekSiapAudio = false;
let panelAudio = null;
let unduhanAudio = null;
// Surah yang baru diputar tanpa paket terunduh; tombol unduh ditawarkan di baris Dengar.
let tawaranUnduhAudio = null;

function urlAbsolutAudio(rel) {
  return new URL(rel, window.location.href).href;
}

async function bukaCacheAudio() {
  if (!('caches' in window)) return null;
  try {
    return await caches.open(AUDIO_CACHE);
  } catch {
    return null;
  }
}

async function penandaAudioAda(rel) {
  const cache = await bukaCacheAudio();
  if (!cache) return false;
  try {
    return Boolean(await cache.match(urlAbsolutAudio(rel)));
  } catch {
    return false;
  }
}

async function audioSurahSiap(surah) {
  if (isJuz30Surah(surah.id)) return penandaAudioAda(AUDIO_MARKER_PAKET);
  return penandaAudioAda(urlPenandaSurah(surah.id));
}

/** Ukuran unduhan audio: paket Juz 30 atau ukuran surah dari katalog. */
function ukuranAudioSurah(surah) {
  if (isJuz30Surah(surah.id)) return AppState.katalog?.audio?.paketJuz30?.ukuran || 0;
  return cariSurahKatalog(surah.id)?.audioUkuran || 0;
}

function downlinkAudio() {
  const koneksi = navigator.connection;
  return koneksi && Number.isFinite(koneksi.downlink) ? koneksi.downlink : 2;
}

function barisInfoAudio(label, nilai) {
  const baris = document.createElement('div');
  baris.className = 'audio-info-baris';
  const dt = document.createElement('dt');
  dt.textContent = label;
  const dd = document.createElement('dd');
  dd.textContent = nilai;
  baris.append(dt, dd);
  return baris;
}

function berkasAudioSurah(surah) {
  const entri = cariSurahKatalog(surah.id);
  const nomor = entri?.nomor ?? surah.nomor;
  return (surah.ayat || []).map((ayah) => ({
    virtual: urlAbsolutAudio(urlAudio(nomor, ayah.nomor)),
    remote: urlAudioRemote(nomor, ayah.nomor),
  }));
}

function buatPanelAudio(surah) {
  const paket = isJuz30Surah(surah.id);
  const katalog = cariSurahKatalog(surah.id);
  const berkas = paket
    ? (AppState.dataset?.surah || []).flatMap((s) => berkasAudioSurah(s))
    : berkasAudioSurah(surah);
  const ukuran = paket
    ? AppState.katalog?.audio?.paketJuz30?.ukuran || 0
    : katalog?.audioUkuran || 0;
  return {
    paket,
    surahId: surah.id,
    surahNama: surah.nama,
    files: berkas,
    ukuran,
    tersimpanFile: 0,
    tersimpanBytes: 0,
    status: 'memeriksa',
    pesan: '',
    error: false,
    bytesAwal: 0,
  };
}

function renderAudioPanel(panel) {
  if (!panel || !dom.audioModal) return;
  const jumlah = panel.files.length;
  const persen = jumlah ? Math.round((panel.tersimpanFile / jumlah) * 100) : 0;
  const bytes = panel.tersimpanBytes || 0;
  const judul = panel.paket ? 'Audio Juz 30' : `Audio ${panel.surahNama}`;
  dom.audioModalJudul.textContent = judul;

  let deskripsi = panel.paket
    ? `Paket audio Juz 30 (37 surah, 564 ayat) dibaca ${AUDIO_QARI.nama}. Unduh sekali, lalu bisa diputar offline. Butuh internet dan ruang ${formatMB(panel.ukuran)}.`
    : `Audio surah ini tidak ikut dipasang. Putar online, atau unduh sekali agar bisa diputar offline. Butuh ruang ${formatMB(panel.ukuran)}.`;
  if (panel.status === 'selesai') {
    deskripsi = panel.paket
      ? 'Paket audio Juz 30 sudah tersimpan dan siap diputar offline.'
      : `Audio ${panel.surahNama} sudah tersimpan dan siap diputar offline.`;
  }
  dom.audioModalDesc.textContent = deskripsi;

  dom.audioModalInfo.replaceChildren(
    barisInfoAudio('Qari', AUDIO_QARI.nama),
    barisInfoAudio('Kualitas', AUDIO_QARI.bitrate),
    barisInfoAudio(
      'Isi',
      panel.paket ? `37 surah · ${jumlah} ayat` : `${jumlah} ayat`
    ),
    barisInfoAudio('Ukuran', formatMB(panel.ukuran)),
    barisInfoAudio(
      'Perkiraan',
      formatDurasi(perkiraanDetik(panel.ukuran, downlinkAudio()))
    )
  );

  const adaProgres =
    panel.status === 'mengunduh' || (panel.status === 'info' && panel.tersimpanFile > 0);
  dom.audioProgress.hidden = !adaProgres;
  if (adaProgres) {
    dom.audioProgressLabel.textContent =
      panel.status === 'mengunduh'
        ? panel.paket
          ? 'Mengunduh paket Juz 30…'
          : `Mengunduh ${panel.surahNama}…`
        : 'Unduhan siap dilanjutkan';
    dom.audioProgressPersen.textContent = `${persen}%`;
    dom.audioProgressFill.style.width = `${persen}%`;
    dom.audioProgressTrack.setAttribute('aria-valuenow', String(persen));
    dom.audioProgressDetail.textContent = `${panel.tersimpanFile} dari ${jumlah} ayat · ${formatMB(bytes)} dari ${formatMB(panel.ukuran)}`;
  }

  const utama = dom.btnAudioUtama;
  const online = dom.btnAudioOnline;
  const batal = dom.btnAudioBatal;
  utama.hidden = false;
  utama.disabled = false;
  online.hidden = true;
  batal.hidden = true;

  if (panel.status === 'memeriksa') {
    utama.disabled = true;
    utama.textContent = 'Memeriksa…';
  } else if (panel.status === 'mengunduh') {
    utama.hidden = true;
    batal.hidden = false;
  } else if (panel.status === 'selesai') {
    utama.textContent = 'Putar sekarang';
  } else {
    const lanjut = panel.tersimpanFile > 0;
    utama.textContent = `${lanjut ? 'Lanjutkan unduhan' : panel.paket ? 'Unduh paket' : 'Unduh surah'} (${formatMB(panel.ukuran)})`;
    if (!panel.paket) {
      online.hidden = false;
      online.textContent = 'Putar online';
    }
  }

  const teks = panel.status === 'selesai' ? 'Siap diputar offline.' : panel.pesan;
  dom.audioFeedback.hidden = !teks;
  dom.audioFeedback.className = `jelajah-feedback${panel.error ? ' is-error' : ''}`;
  dom.audioFeedback.textContent = teks;
}

async function tandaiAudioSelesai(panel, cache) {
  const rel = panel.paket ? AUDIO_MARKER_PAKET : urlPenandaSurah(panel.surahId);
  await cache.put(
    urlAbsolutAudio(rel),
    new Response(
      JSON.stringify({
        selesaiPada: new Date().toISOString(),
        ukuran: panel.ukuran,
        jumlahAyat: panel.files.length,
      }),
      { headers: { 'Content-Type': 'application/json' } }
    )
  );
  panel.tersimpanFile = panel.files.length;
  panel.tersimpanBytes = panel.ukuran;
  panel.status = 'selesai';
  panel.pesan = '';
  panel.error = false;
  // Paket/surah sudah lengkap: tawaran "Unduh untuk offline" tidak perlu lagi.
  if (
    tawaranUnduhAudio &&
    (panel.paket ? isJuz30Surah(tawaranUnduhAudio) : tawaranUnduhAudio === panel.surahId)
  ) {
    tawaranUnduhAudio = null;
    renderDengar();
  }
}

async function periksaPanelAudio(panel) {
  if (await penandaAudioAda(panel.paket ? AUDIO_MARKER_PAKET : urlPenandaSurah(panel.surahId))) {
    if (panelAudio !== panel) return;
    panel.status = 'selesai';
    panel.tersimpanFile = panel.files.length;
    panel.tersimpanBytes = panel.ukuran;
    renderAudioPanel(panel);
    return;
  }
  const cache = await bukaCacheAudio();
  if (cache && panel.files.length) {
    const ada = await Promise.all(
      panel.files.map((f) => cache.match(f.virtual).then(Boolean).catch(() => false))
    );
    if (panelAudio !== panel) return;
    panel.tersimpanFile = ada.filter(Boolean).length;
    panel.tersimpanBytes = Math.round((panel.ukuran * panel.tersimpanFile) / panel.files.length);
    if (panel.tersimpanFile === panel.files.length) {
      await tandaiAudioSelesai(panel, cache);
      renderAudioPanel(panel);
      return;
    }
  }
  if (panelAudio !== panel) return;
  panel.status = 'info';
  panel.pesan = '';
  panel.error = false;
  renderAudioPanel(panel);
}

function bukaModalAudio(surah) {
  if (!dom.audioModal || !surah) return;
  if (panelAudio) return;
  const panel = buatPanelAudio(surah);
  panelAudio = panel;
  simpanFokusModal();
  renderAudioPanel(panel);
  dom.audioModal.hidden = false;
  dom.btnAudioUtama?.focus();
  periksaPanelAudio(panel);
}

function batalkanUnduhanAudio() {
  if (!unduhanAudio) return;
  try {
    unduhanAudio.controller.abort();
  } catch {
    // AbortController bisa sudah selesai; abaikan.
  }
}

function tutupAudioModal() {
  if (!dom.audioModal || dom.audioModal.hidden) return;
  batalkanUnduhanAudio();
  dom.audioModal.hidden = true;
  panelAudio = null;
  pulihkanFokusModal();
}

async function mulaiUnduhAudio(panel) {
  if (!panel || unduhanAudio || !panel.files.length) return;
  const cache = await bukaCacheAudio();
  if (!cache) {
    panel.status = 'gagal';
    panel.error = true;
    panel.pesan = 'Penyimpanan audio tidak tersedia di browser ini.';
    renderAudioPanel(panel);
    return;
  }

  const ada = await Promise.all(
    panel.files.map((f) => cache.match(f.virtual).then(Boolean).catch(() => false))
  );
  const belum = panel.files.filter((_, i) => !ada[i]);
  panel.tersimpanFile = panel.files.length - belum.length;
  panel.tersimpanBytes = Math.round((panel.ukuran * panel.tersimpanFile) / panel.files.length);

  if (!belum.length) {
    try {
      await tandaiAudioSelesai(panel, cache);
      renderAudioPanel(panel);
    } catch {
      panel.status = 'gagal';
      panel.error = true;
      panel.pesan = 'Audio sudah lengkap, tetapi penandanya gagal disimpan. Coba lagi.';
      renderAudioPanel(panel);
    }
    return;
  }

  const controller = new AbortController();
  const aktif = { panel, controller };
  unduhanAudio = aktif;
  panel.bytesAwal = panel.tersimpanBytes;
  panel.status = 'mengunduh';
  panel.pesan = '';
  panel.error = false;
  renderAudioPanel(panel);
  const mulai = performance.now();
  let indeks = 0;

  const perbarui = () => {
    if (panelAudio !== panel) return;
    panel.tersimpanBytes = Math.round((panel.ukuran * panel.tersimpanFile) / panel.files.length);
    renderAudioPanel(panel);
    const persen = Math.round((panel.tersimpanFile / panel.files.length) * 100);
    dom.audioProgressPersen.textContent = `${persen}%`;
    dom.audioProgressFill.style.width = `${persen}%`;
    dom.audioProgressTrack.setAttribute('aria-valuenow', String(persen));
    const detik = (performance.now() - mulai) / 1000;
    const baru = panel.tersimpanBytes - panel.bytesAwal;
    let sisa = '';
    if (detik > 0.5 && baru > 0 && panel.tersimpanBytes < panel.ukuran) {
      sisa = ` · ${formatDurasi(((panel.ukuran - panel.tersimpanBytes) / baru) * detik)} tersisa`;
    }
    dom.audioProgressDetail.textContent = `${panel.tersimpanFile} dari ${panel.files.length} ayat · ${formatMB(panel.tersimpanBytes)} dari ${formatMB(panel.ukuran)}${sisa}`;
  };

  const kerja = async () => {
    while (true) {
      if (controller.signal.aborted) throw new DOMException('Dibatalkan', 'AbortError');
      const i = indeks++;
      if (i >= belum.length) return;
      const berkas = belum[i];
      const res = await fetch(berkas.remote, {
        signal: controller.signal,
        mode: 'cors',
        cache: 'no-store',
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const isi = await res.arrayBuffer();
      await cache.put(
        berkas.virtual,
        new Response(isi, { headers: { 'Content-Type': 'audio/mpeg' } })
      );
      panel.tersimpanFile += 1;
      perbarui();
    }
  };

  try {
    const hasil = await Promise.allSettled(
      Array.from({ length: Math.min(4, belum.length) }, () => kerja())
    );
    const gagal = hasil.find((r) => r.status === 'rejected');
    if (gagal) throw gagal.reason;
    if (panelAudio !== panel) return;
    await tandaiAudioSelesai(panel, cache);
    panel.tersimpanBytes = panel.ukuran;
    renderAudioPanel(panel);
  } catch (error) {
    if (panelAudio !== panel) return;
    if (error?.name === 'AbortError' || controller.signal.aborted) {
      panel.status = 'info';
      panel.pesan = 'Unduhan dibatalkan. Sebagian yang sudah selesai tetap tersimpan.';
      panel.error = false;
    } else {
      panel.status = 'gagal';
      panel.pesan = 'Unduhan belum selesai. Periksa koneksi internet lalu coba lagi.';
      panel.error = true;
    }
    renderAudioPanel(panel);
  } finally {
    if (unduhanAudio === aktif) unduhanAudio = null;
  }
}

const labelUlang = (pilihan) =>
  ({ 1: 'Ulang: 1×', 3: 'Ulang: 3×', 5: 'Ulang: 5×', 10: 'Ulang: 10×', 0: 'Ulang: Terus' }[pilihan] ||
    'Ulang: 1×');

function teksHitunganUlang() {
  if (statusAudio !== 'memutar' || ulangTotal <= 1) return '';
  return ulangTotal === Infinity ? `Ke-${ulangKe}` : `${ulangKe} dari ${ulangTotal}`;
}

function renderDengar() {
  const surah = getCurrentSurah();
  const ayah = getCurrentAyah();
  if (!surah || !ayah) return;
  // Di mode Sembunyi dan Uji (termasuk sesi muraja'ah), audio akan membocorkan jawaban.
  const modeCocok = AppState.mode === 'susun' || AppState.mode === 'baca';
  dom.dengar.hidden = !modeCocok;

  const label = { memutar: 'Hentikan', selesai: 'Dengar lagi' }[statusAudio] || 'Dengar';
  dom.dengarLabel.textContent = label;
  dom.btnDengar.setAttribute('aria-label', `${label} ayat ${ayah.nomor}`);
  if (dom.btnUlangAudio) {
    const hitung = teksHitunganUlang();
    const pilihan = labelUlang(AppState.audioUlang);
    // Hitungan tampil di dalam tombol Ulang (tidak menambah baris); kembali ke label semula setelah selesai.
    dom.btnUlangAudio.textContent = hitung || pilihan;
    dom.btnUlangAudio.setAttribute(
      'aria-label',
      hitung ? `Pengulangan ayat, ${hitung}` : `Pilih jumlah pengulangan ayat, sekarang ${pilihan}`
    );
  }
  dom.dengarStatus.textContent =
    statusAudio === 'gagal'
      ? navigator.onLine
        ? 'Audio belum bisa diputar. Coba lagi, ya.'
        : 'Audio belum tersedia offline. Unduh dulu, ya.'
      : '';
  renderTombolUnduhAudio(surah);
  renderRekam();
}

/** Tombol teks kecil di bawah baris Dengar setelah memutar tanpa unduhan. */
function renderTombolUnduhAudio(surah) {
  const tombol = dom.btnUnduhAudio;
  if (!tombol) return;
  if (tawaranUnduhAudio !== surah.id) {
    tombol.hidden = true;
    return;
  }
  tombol.textContent = `Unduh untuk offline (${formatMB(ukuranAudioSurah(surah))})`;
  tombol.hidden = false;
  const surahId = surah.id;
  audioSurahSiap(surah)
    .then((siap) => {
      if (!siap || tawaranUnduhAudio !== surahId) return;
      tawaranUnduhAudio = null;
      if (getCurrentSurah()?.id === surahId) tombol.hidden = true;
    })
    .catch(() => {});
}

/** Hentikan dan lepaskan audio, supaya ayat lama tidak mungkin terputar lagi. */
function hentikanAudio(statusBaru = 'siap') {
  if (jedaUlangTimer) {
    clearTimeout(jedaUlangTimer);
    jedaUlangTimer = null;
  }
  ulangKe = 1;
  ulangTotal = 1;
  putaranAudio += 1;
  statusAudio = statusBaru;
  if (dom.audioAyah.hasAttribute('src')) {
    dom.audioAyah.pause();
    dom.audioAyah.removeAttribute('src');
    dom.audioAyah.load();
  }
  renderDengar();
}

function putarAudioSekarang(surah, ayah, { remote = false } = {}) {
  const entri = cariSurahKatalog(surah.id);
  const nomor = entri?.nomor ?? surah.nomor;
  if (!nomor) return;
  const putaran = ++putaranAudio;
  if (jedaUlangTimer) {
    clearTimeout(jedaUlangTimer);
    jedaUlangTimer = null;
  }
  ulangTotal = AppState.audioUlang === 0 ? Infinity : AppState.audioUlang;
  ulangKe = 1;
  statusAudio = 'memutar';
  hentikanSumberRekam();
  dom.audioAyah.src = remote ? urlAudioRemote(nomor, ayah.nomor) : urlAudio(nomor, ayah.nomor);
  renderDengar();
  dom.audioAyah.play().catch(() => {
    if (putaran === putaranAudio) hentikanAudio('gagal');
  });
}

function lanjutkanUlang(putaran) {
  if (putaran !== putaranAudio || statusAudio !== 'memutar') return;
  const audio = dom.audioAyah;
  if (!audio.hasAttribute('src')) return;
  audio.currentTime = 0;
  audio.play().catch(() => {
    if (putaran === putaranAudio) hentikanAudio('gagal');
  });
}

function selesaiSatuPutaran(audio) {
  if (statusAudio !== 'memutar' || !audio.ended) return;
  if (ulangTotal !== Infinity && ulangKe >= ulangTotal) {
    hentikanAudio('selesai');
    return;
  }
  ulangKe += 1;
  renderDengar();
  const putaran = putaranAudio;
  jedaUlangTimer = setTimeout(() => {
    jedaUlangTimer = null;
    lanjutkanUlang(putaran);
  }, 1000);
}

function gantiUlangAudio() {
  SFX.playTap();
  if (statusAudio === 'memutar') hentikanAudio();
  const i = PILIHAN_ULANG.indexOf(AppState.audioUlang);
  AppState.audioUlang = PILIHAN_ULANG[(i + 1) % PILIHAN_ULANG.length];
  persistState();
  renderDengar();
}

async function toggleDengar() {
  if (statusAudio === 'memutar') {
    hentikanAudio();
    return;
  }
  if (cekSiapAudio) return;
  const surah = getCurrentSurah();
  const ayah = getCurrentAyah();
  if (!surah || !ayah) return;
  const nomor = cariSurahKatalog(surah.id)?.nomor ?? surah.nomor;
  cekSiapAudio = true;
  dom.btnDengar.disabled = true;
  try {
    const surahSiap = await audioSurahSiap(surah);
    const siap = surahSiap || (await penandaAudioAda(urlAudio(nomor, ayah.nomor)));
    if (getCurrentSurah()?.id !== surah.id || getCurrentAyah()?.nomor !== ayah.nomor) return;
    if (!siap && !navigator.onLine) {
      // Belum tersimpan dan tidak ada internet: jangan buka modal, cukup beri pesan.
      statusAudio = 'gagal';
      renderDengar();
      return;
    }
    // Paket/surah belum terunduh: tawarkan unduhan setelah ayat diputar.
    if (!surahSiap) tawaranUnduhAudio = surah.id;
    // Kunjungan pertama: service worker belum mengendalikan halaman, jadi alamat
    // audio/qari/... belum dilayani. Putar langsung dari sumbernya.
    const remote = !siap && !navigator.serviceWorker?.controller;
    putarAudioSekarang(surah, ayah, { remote });
  } finally {
    cekSiapAudio = false;
    dom.btnDengar.disabled = false;
  }
}

function bindAudio() {
  const audio = dom.audioAyah;
  dom.btnDengar.addEventListener('click', toggleDengar);
  // Event media datang belakangan, jadi keadaan audio saat ini selalu diperiksa ulang.
  audio.addEventListener('ended', () => selesaiSatuPutaran(audio));
  dom.btnUlangAudio?.addEventListener('click', gantiUlangAudio);
  dom.btnRekam?.addEventListener('click', () => {
    SFX.playTap();
    mulaiRekam();
  });
  dom.btnDengarRekaman?.addEventListener('click', toggleDengarGantian);
  // Dijeda dari luar aplikasi, mis. ada telepon masuk atau tombol headset.
  audio.addEventListener('pause', () => {
    if (statusAudio === 'memutar' && audio.paused && !audio.ended) hentikanAudio();
  });
  audio.addEventListener('error', () => {
    if (statusAudio === 'memutar' && audio.error) hentikanAudio('gagal');
  });

  dom.btnAudioTutup?.addEventListener('click', () => {
    SFX.playTap();
    tutupAudioModal();
  });
  dom.audioModal?.addEventListener('click', (event) => {
    if (event.target === dom.audioModal) tutupAudioModal();
  });
  dom.btnAudioUtama?.addEventListener('click', () => {
    const panel = panelAudio;
    if (!panel) return;
    SFX.playTap();
    if (panel.status === 'selesai') {
      tutupAudioModal();
      const surah = getCurrentSurah();
      const ayah = getCurrentAyah();
      if (surah && ayah) putarAudioSekarang(surah, ayah);
      return;
    }
    mulaiUnduhAudio(panel);
  });
  dom.btnAudioOnline?.addEventListener('click', () => {
    SFX.playTap();
    tutupAudioModal();
    const surah = getCurrentSurah();
    const ayah = getCurrentAyah();
    if (surah && ayah) putarAudioSekarang(surah, ayah, { remote: !navigator.serviceWorker?.controller });
  });
  dom.btnUnduhAudio?.addEventListener('click', () => {
    SFX.playTap();
    const surah = getCurrentSurah();
    if (surah) bukaModalAudio(surah);
  });
  dom.btnAudioBatal?.addEventListener('click', () => {
    SFX.playTap();
    batalkanUnduhanAudio();
  });
}

/* ============================================================================
   MP-14: rekam suara sendiri — hanya di memori, maks 60 detik, tanpa simpan/kirim
   ============================================================================ */
const rekam = {
  status: 'kosong', // 'kosong' | 'merekam' | 'siap'
  potongan: [],
  konteks: null,
  prosesor: null,
  aliran: null,
  timer: null,
  buffer: null,
  sumber: null,
  gantian: false,
};
let rekamKonteks = null;

function teksStatusRekam(teks) {
  if (dom.rekamStatus) dom.rekamStatus.textContent = teks || '';
}

function renderRekam() {
  if (!dom.btnRekam || !dom.rekamBar) return;
  // Hanya di mode Baca: di Susun, bar rekam menambah 64 px tinggi sehingga pilihan kata
  // turun dari 664 ke 728 px di 360×740 (tata letak Susun harus tetap seperti A12).
  const modeCocok = AppState.mode === 'baca';
  dom.rekamBar.hidden = !modeCocok;
  dom.btnRekam.textContent = rekam.status === 'merekam' ? 'Berhenti' : 'Rekam';
  dom.btnRekam.setAttribute(
    'aria-label',
    rekam.status === 'merekam' ? 'Berhenti merekam suara' : 'Rekam suara sendiri'
  );
  dom.btnRekam.classList.toggle('is-merekam', rekam.status === 'merekam');
  dom.btnDengarRekaman.hidden = !(rekam.status === 'siap' && rekam.buffer);
  dom.btnDengarRekaman.textContent = rekam.sumber ? 'Hentikan' : 'Dengar gantian';
}

function hentikanSumberRekam() {
  if (!rekam.sumber) return;
  const sumber = rekam.sumber;
  rekam.sumber = null;
  sumber.onended = null;
  try {
    sumber.stop();
  } catch {}
}

async function mulaiRekam() {
  if (rekam.status === 'merekam') {
    await selesaikanRekam();
    return;
  }
  const md = navigator.mediaDevices;
  if (!md || typeof md.getUserMedia !== 'function') {
    teksStatusRekam('Perangkat ini belum punya mikrofon.');
    return;
  }
  const surahAwal = getCurrentSurah();
  const ayahAwal = getCurrentAyah();
  let aliran;
  // Izin mikrofon baru diminta di sini, saat tombol Rekam ditekan.
  try {
    aliran = await md.getUserMedia({ audio: true });
  } catch (err) {
    const nama = err?.name || '';
    if (nama === 'NotAllowedError' || nama === 'SecurityError') {
      teksStatusRekam('Izin mikrofon ditolak. Rekaman tidak dibuat.');
    } else if (
      nama === 'NotFoundError' ||
      nama === 'OverconstrainedError' ||
      nama === 'NotReadableError'
    ) {
      teksStatusRekam('Perangkat ini belum punya mikrofon.');
    } else {
      teksStatusRekam('Mikrofon belum bisa dipakai. Coba lagi, ya.');
    }
    return;
  }
  if (getCurrentSurah() !== surahAwal || getCurrentAyah() !== ayahAwal) {
    aliran.getTracks().forEach((t) => t.stop());
    return;
  }
  const Ctx = window.AudioContext || window.webkitAudioContext;
  if (!Ctx) {
    aliran.getTracks().forEach((t) => t.stop());
    teksStatusRekam('Perangkat ini belum bisa merekam.');
    return;
  }
  const konteks = new Ctx();
  const sumber = konteks.createMediaStreamSource(aliran);
  const prosesor = konteks.createScriptProcessor(4096, 1, 1);
  const sunyi = konteks.createGain();
  sunyi.gain.value = 0; // bukan ke speaker: hanya agar prosesor berjalan
  rekam.status = 'merekam';
  rekam.potongan = [];
  rekam.buffer = null;
  rekam.konteks = konteks;
  rekam.prosesor = prosesor;
  rekam.aliran = aliran;
  const sampleRate = konteks.sampleRate || 44100;
  const batasSampel = BATAS_REKAM_DETIK * sampleRate;
  let jumlah = 0;
  prosesor.onaudioprocess = (ev) => {
    if (rekam.status !== 'merekam' || rekam.prosesor !== prosesor) return;
    const data = new Float32Array(ev.inputBuffer.getChannelData(0));
    const sisa = batasSampel - jumlah;
    if (sisa <= 0) return;
    const potong = data.length > sisa ? data.subarray(0, sisa) : data;
    rekam.potongan.push(potong);
    jumlah += potong.length;
    if (jumlah >= batasSampel) selesaikanRekam();
  };
  sumber.connect(prosesor);
  prosesor.connect(sunyi);
  sunyi.connect(konteks.destination);
  rekam.timer = setTimeout(() => {
    if (rekam.status === 'merekam') selesaikanRekam();
  }, BATAS_REKAM_DETIK * 1000);
  teksStatusRekam('Merekam… tekan Berhenti. Paling lama 60 detik.');
  renderRekam();
}

async function selesaikanRekam() {
  if (rekam.status !== 'merekam') return;
  rekam.status = 'memproses';
  if (rekam.timer) {
    clearTimeout(rekam.timer);
    rekam.timer = null;
  }
  const konteks = rekam.konteks;
  const prosesor = rekam.prosesor;
  const aliran = rekam.aliran;
  const potongan = rekam.potongan;
  const sampleRate = konteks?.sampleRate || 44100;
  rekam.konteks = null;
  rekam.prosesor = null;
  rekam.aliran = null;
  rekam.potongan = [];
  if (prosesor) {
    prosesor.onaudioprocess = null;
    try {
      prosesor.disconnect();
    } catch {}
  }
  aliran?.getTracks().forEach((t) => t.stop());
  if (konteks) {
    try {
      konteks.close();
    } catch {}
  }
  if (!potongan.length) {
    rekam.status = 'kosong';
    teksStatusRekam('Belum ada suara yang terekam.');
    renderRekam();
    return;
  }
  const detik = durasiPotongan(potongan, sampleRate);
  let buffer = null;
  try {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!rekamKonteks) rekamKonteks = new Ctx();
    // WAV di memori dibaca lewat Web Audio; tidak ada blob URL, CSP tetap.
    buffer = await rekamKonteks.decodeAudioData(buatWav(potongan, sampleRate));
  } catch {
    rekam.status = 'kosong';
    teksStatusRekam('Rekaman belum bisa diputar di perangkat ini.');
    renderRekam();
    return;
  }
  rekam.buffer = buffer;
  rekam.status = 'siap';
  teksStatusRekam(
    `Rekaman siap (${detik} dtk). Hanya di memori, hilang saat pindah ayat.`
  );
  renderRekam();
}

function putarRekamanSendiri({ gantian = false } = {}) {
  if (!rekam.buffer) return;
  const Ctx = window.AudioContext || window.webkitAudioContext;
  if (!rekamKonteks) rekamKonteks = new Ctx();
  if (rekamKonteks.state === 'suspended') rekamKonteks.resume().catch(() => {});
  hentikanSumberRekam();
  if (statusAudio === 'memutar') hentikanAudio();
  const sumber = rekamKonteks.createBufferSource();
  sumber.buffer = rekam.buffer;
  sumber.connect(rekamKonteks.destination);
  rekam.sumber = sumber;
  rekam.gantian = gantian;
  sumber.onended = () => {
    if (rekam.sumber !== sumber) return;
    rekam.sumber = null;
    const lanjut = rekam.gantian;
    rekam.gantian = false;
    // Bergantian: setelah suara sendiri, qari menyusul.
    if (lanjut && rekam.status === 'siap') toggleDengar();
    renderRekam();
  };
  sumber.start();
  renderRekam();
}

function toggleDengarGantian() {
  SFX.playTap();
  if (rekam.sumber) {
    hentikanSumberRekam();
    renderRekam();
    return;
  }
  putarRekamanSendiri({ gantian: true });
}

/** Buang rekaman dari memori: dipanggil saat pindah ayat, surah, mode, atau tampilan. */
function hapusRekaman() {
  if (rekam.timer) {
    clearTimeout(rekam.timer);
    rekam.timer = null;
  }
  hentikanSumberRekam();
  if (rekam.prosesor) {
    rekam.prosesor.onaudioprocess = null;
    try {
      rekam.prosesor.disconnect();
    } catch {}
  }
  rekam.aliran?.getTracks().forEach((t) => t.stop());
  if (rekam.konteks) {
    try {
      rekam.konteks.close();
    } catch {}
  }
  if (rekam.gantian && statusAudio === 'memutar') hentikanAudio();
  rekam.gantian = false;
  rekam.status = 'kosong';
  rekam.potongan = [];
  rekam.konteks = null;
  rekam.prosesor = null;
  rekam.aliran = null;
  rekam.buffer = null;
  teksStatusRekam('');
  renderRekam();
}

function renderAyahCard() {
  const surah = getCurrentSurah();
  const ayah = getCurrentAyah();
  if (!surah || !ayah) return;

  const progress = getAyahProgress(surah.id, ayah.nomor);
  const isSusunMode = AppState.mode === 'susun';

  dom.ayahPosition.textContent = `Ayat ${ayah.nomor}/${surah.ayat.length}`;

  dom.ayahStatusText.classList.remove('is-hafal', 'is-ulang');
  if (progress.status === 'hafal') {
    dom.ayahStatusText.textContent = 'Sudah hafal';
    dom.ayahStatusText.classList.add('is-hafal');
  } else if (progress.status === 'ulang') {
    dom.ayahStatusText.textContent = 'Perlu diulang';
    dom.ayahStatusText.classList.add('is-ulang');
  } else {
    dom.ayahStatusText.textContent = '';
  }

  dom.repeatLabel.textContent = `Diulang ×${progress.repeats}`;
  dom.btnRepeat.hidden = isSusunMode || !AppState.modeLengkap;
  // Di mode Susun, status hafal ditandai otomatis oleh permainan.
  dom.assessmentRow.hidden = isSusunMode;
  dom.livesIndicator.hidden = !isSusunMode;

  // Di mode Susun, basmalah sudah ada di halaman mushaf.
  const showBismillah = !isSusunMode && ayah.nomor === 1 && Boolean(surah.bismillah);
  dom.bismillahLine.hidden = !showBismillah;
  if (showBismillah) {
    dom.bismillahLine.textContent = surah.bismillah;
  }

  dom.modeButtons.forEach((btn) => {
    const active = btn.dataset.mode === AppState.mode;
    btn.classList.toggle('is-active', active);
    btn.setAttribute('aria-selected', String(active));
    const dasar = btn.dataset.mode === 'susun' || btn.dataset.mode === 'baca';
    btn.hidden = !dasar && !AppState.modeLengkap;
  });

  // Tampilkan panggung sesuai mode aktif
  dom.susunStage.hidden = !isSusunMode;
  dom.halaman.hidden = !isSusunMode;
  dom.workspace.dataset.mode = AppState.mode;
  dom.arabicStage.hidden = isSusunMode;
  dom.helperStrip.hidden = isSusunMode;

  renderBarSesi();
  renderDengar();

  if (isSusunMode) {
    renderSusunGameplay(surah, ayah);
    renderHalaman(surah);
  } else {
    renderChunksAndHint(ayah);
  }

  // Terjemahan
  dom.ayahTranslation.textContent = ayah.terjemahan;
  dom.ayahTranslation.hidden = !AppState.showTranslation;
  if (dom.ayahNote) {
    dom.ayahNote.textContent = ayah.catatan || '';
    dom.ayahNote.hidden = !AppState.showTranslation || !ayah.catatan;
  }
  dom.btnToggleTranslation.textContent = AppState.showTranslation
    ? 'Sembunyikan'
    : 'Tampilkan';
  dom.btnToggleTranslation.setAttribute(
    'aria-expanded',
    String(AppState.showTranslation)
  );

  // Tombol penilaian mandiri
  const isUlang = progress.status === 'ulang';
  const isHafal = progress.status === 'hafal';
  dom.btnMarkUlang.classList.toggle('is-active', isUlang);
  dom.markUlangLabel.textContent = isUlang ? 'Batalkan tanda' : 'Tandai perlu diulang';
  dom.btnMarkHafal.classList.toggle('is-active', isHafal);
  dom.markHafalLabel.textContent = isHafal ? 'Batalkan hafal' : 'Tandai hafal';

  // Tombol navigasi
  dom.btnPrevAyah.disabled = AppState.activeAyahIndex === 0;
  dom.btnNextAyah.disabled = AppState.activeAyahIndex >= surah.ayat.length - 1;
}

function renderAyahGrid() {
  const surah = getCurrentSurah();
  if (!surah) return;

  dom.filterButtons.forEach((btn) => {
    btn.classList.toggle('is-active', btn.dataset.filter === AppState.filter);
  });

  dom.ayahGrid.innerHTML = '';
  let visibleCount = 0;

  surah.ayat.forEach((ayat, index) => {
    const progress = getAyahProgress(surah.id, ayat.nomor);
    if (AppState.filter !== 'semua' && progress.status !== AppState.filter) {
      return;
    }

    visibleCount += 1;
    const tile = document.createElement('button');
    tile.type = 'button';
    tile.className = 'ayah-tile';
    tile.setAttribute('role', 'listitem');

    if (progress.status === 'hafal') tile.classList.add('is-hafal');
    if (progress.status === 'ulang') tile.classList.add('is-ulang');
    if (index === AppState.activeAyahIndex) tile.classList.add('is-current');

    const statusLabel =
      progress.status === 'hafal'
        ? 'sudah hafal'
        : progress.status === 'ulang'
        ? 'perlu diulang'
        : 'belum ditandai';
    tile.setAttribute('aria-label', `Ayat ${ayat.nomor}, ${statusLabel}`);
    tile.textContent = String(ayat.nomor);

    if (progress.status === 'hafal' || progress.status === 'ulang') {
      const mark = document.createElement('span');
      mark.className = 'ayah-tile-mark';
      mark.setAttribute('aria-hidden', 'true');
      mark.textContent = progress.status === 'hafal' ? '✓' : '!';
      tile.appendChild(mark);
    }

    tile.addEventListener('click', () => {
      SFX.playTap();
      goToAyah(index);
      setActiveView('latihan');
    });

    dom.ayahGrid.appendChild(tile);
  });

  dom.ayahGridEmpty.hidden = visibleCount > 0;
}

function renderResetControls() {
  dom.btnResetProgress.hidden = AppState.confirmingReset;
  dom.btnResetConfirm.hidden = !AppState.confirmingReset;
  dom.btnResetCancel.hidden = !AppState.confirmingReset;
}

function showBackupFeedback(message, isError = false) {
  dom.backupFeedback.textContent = message;
  dom.backupFeedback.classList.toggle('is-error', isError);
  dom.backupFeedback.hidden = false;
}

// ---- Bagikan aplikasi ke teman (Pengaturan) --------------------------------
// Teks ajakan berbagi; tanpa emoji agar terbaca di semua perangkat, dan tautan
// hanya muncul satu kali.
const TEKS_BAGIKAN = [
  'Yuk jaga hafalan bareng Murajaah-play',
  'Susun ayat sambil main, dengar qari, dan ulang hafalan sesuai jadwal. Gratis, tanpa iklan.',
  'https://421zona.github.io/murajaah-play/',
].join('\n');

/**
 * Bagikan teks lewat menu berbagi HP (navigator.share). Bila tidak didukung,
 * salin teksnya ke papan klip. Hasil: "dibagikan", "dibatalkan", "disalin",
 * atau "gagal". Menutup menu berbagi ("dibatalkan") bukan kegagalan.
 */
async function bagikanAplikasi({ teks = TEKS_BAGIKAN, share, clipboard } = {}) {
  const nav = typeof navigator === 'undefined' ? {} : navigator;
  const shareFn =
    share === undefined
      ? typeof nav.share === 'function'
        ? nav.share.bind(nav)
        : null
      : share;

  if (typeof shareFn === 'function') {
    try {
      await shareFn({ title: 'Murajaah-play', text: teks });
      return 'dibagikan';
    } catch (error) {
      // Pengguna menutup menu berbagi: jangan salin diam-diam dan jangan gagal.
      if (error && error.name === 'AbortError') return 'dibatalkan';
    }
  }

  const tulis =
    clipboard ||
    (nav.clipboard && typeof nav.clipboard.writeText === 'function'
      ? nav.clipboard.writeText.bind(nav.clipboard)
      : null);
  if (!tulis) return 'gagal';
  try {
    await tulis(teks);
    return 'disalin';
  } catch {
    return 'gagal';
  }
}

function tampilkanStatusBagikan(pesan, gagal) {
  if (!dom.bagikanStatus) return;
  dom.bagikanStatus.textContent = pesan;
  dom.bagikanStatus.classList.toggle('is-error', Boolean(gagal));
  dom.bagikanStatus.hidden = false;
}

async function bagikanAplikasiHandler() {
  SFX.playTap();
  const hasil = await bagikanAplikasi();
  // Dibatalkan: tidak ada pesan; berhasil: kotak pesan disembunyikan.
  if (hasil === 'dibatalkan') return;
  if (hasil === 'dibagikan') {
    if (dom.bagikanStatus) {
      dom.bagikanStatus.hidden = true;
      dom.bagikanStatus.textContent = '';
    }
    return;
  }
  if (hasil === 'disalin') {
    tampilkanStatusBagikan('Teks disalin', false);
    return;
  }
  tampilkanStatusBagikan('Gagal menyalin teks. Coba lagi.', true);
}

// ---- Pengingat harian lewat kalender HP (MP-13) ----------------------------
// Isi berkas .ics disusun di pengingat.js. Di sini hanya tampilan: baca jam
// yang dipilih, kirim berkas lewat menu berbagi atau unduh, lalu beri kabar.
function tampilkanStatusPengingat(pesan, gagal) {
  if (!dom.pengingatStatus) return;
  dom.pengingatStatus.textContent = pesan;
  dom.pengingatStatus.classList.toggle('is-error', Boolean(gagal));
  dom.pengingatStatus.hidden = false;
}

async function tambahPengingatKalenderHandler() {
  SFX.playTap();
  const jam = jamPengingatSah(dom.pengingatJam?.value)
    ? dom.pengingatJam.value
    : PENGINGAT_JAM_BAWAAN;
  let isi;
  try {
    isi = buatPengingatIcs({ jam });
  } catch {
    tampilkanStatusPengingat('Pengingat belum bisa dibuat. Coba lagi.', true);
    return;
  }
  const hasil = await kirimBerkasKalender({ isi });
  if (hasil === 'dibatalkan') return;
  if (hasil === 'dibagikan') {
    tampilkanStatusPengingat('Berkas kalender sudah dibagikan.', false);
    return;
  }
  if (hasil === 'diunduh') {
    tampilkanStatusPengingat(
      'Berkas kalender diunduh. Buka berkasnya untuk menambah pengingat.',
      false
    );
    return;
  }
  tampilkanStatusPengingat(
    'Berkas kalender gagal dibuat. Coba lagi.',
    true
  );
}

// ---- Kirim masukan dari aplikasi (MP-23) -----------------------------------
// Tampilan saja: semua pemeriksaan, penyusunan JSON, dan pengiriman ada di
// masukan.js. Draf isian disimpan terpisah dari data progres supaya tulisan
// pengguna tidak hilang saat pindah layar atau memuat ulang, dan supaya
// kegagalan kirim tidak pernah menghapus tulisan.
const VERSI_APLIKASI = '2.4.0';
const KUNCI_DRAF_MASUKAN = 'hafalan_juz30_masukan_draf_v1';
let masukanSedang = false;

function ambilIsianMasukan() {
  return {
    nama: dom.masukanNama?.value ?? '',
    masukan: dom.masukanIsi?.value ?? '',
    jebakan: dom.masukanJebakan?.value ?? '',
  };
}

function simpanDrafMasukan() {
  try {
    const { nama, masukan } = ambilIsianMasukan();
    localStorage.setItem(KUNCI_DRAF_MASUKAN, JSON.stringify({ nama, masukan }));
  } catch {
    // Penyimpanan penuh atau diblokir: isian tetap ada selama halaman terbuka.
  }
}

function pulihkanDrafMasukan() {
  try {
    const teks = localStorage.getItem(KUNCI_DRAF_MASUKAN);
    if (!teks) return;
    const draf = JSON.parse(teks);
    if (dom.masukanNama && typeof draf?.nama === 'string') {
      dom.masukanNama.value = draf.nama;
    }
    if (dom.masukanIsi && typeof draf?.masukan === 'string') {
      dom.masukanIsi.value = draf.masukan;
    }
  } catch {
    // Draf rusak diabaikan; isian dimulai kosong.
  }
}

function tampilkanStatusMasukan(pesan, gagal) {
  if (!dom.masukanStatus) return;
  dom.masukanStatus.textContent = pesan;
  dom.masukanStatus.classList.toggle('is-error', Boolean(gagal));
  dom.masukanStatus.hidden = false;
}

function aturTombolMasukan(mengirim) {
  if (dom.btnKirimMasukan) dom.btnKirimMasukan.disabled = mengirim;
  const teks = dom.btnKirimMasukanTeks || dom.btnKirimMasukan;
  if (teks) teks.textContent = mengirim ? 'Mengirim…' : 'Kirim';
}

async function kirimMasukanHandler(event) {
  event?.preventDefault();
  if (masukanSedang) return;
  SFX.playTap();
  const isian = ambilIsianMasukan();
  const periksa = periksaIsian({ nama: isian.nama, masukan: isian.masukan });
  if (!periksa.sah) {
    const pesan = periksa.galat.masukan || periksa.galat.nama;
    tampilkanStatusMasukan(pesan, true);
    return;
  }

  masukanSedang = true;
  aturTombolMasukan(true);
  tampilkanStatusMasukan('Mengirim…', false);

  let hasil;
  try {
    hasil = await kirimMasukan({
      nama: periksa.nilai.nama,
      masukan: periksa.nilai.masukan,
      versi: VERSI_APLIKASI,
      jebakan: isian.jebakan,
    });
  } catch {
    hasil = { status: 'gagal', sebab: 'jaringan' };
  } finally {
    masukanSedang = false;
    aturTombolMasukan(false);
  }

  if (hasil.status === 'terkirim') {
    tampilkanStatusMasukan('Terkirim, terima kasih!', false);
    if (dom.masukanIsi) dom.masukanIsi.value = '';
    simpanDrafMasukan();
    return;
  }
  if (hasil.status === 'ditolak') {
    tampilkanStatusMasukan('Belum bisa terkirim. Coba lagi nanti.', true);
    return;
  }
  // Offline, lewat batas waktu, atau gagal jaringan: tulisan tetap utuh.
  tampilkanStatusMasukan('Gagal terkirim. Cek internet, lalu coba lagi.', true);
  simpanDrafMasukan();
}

function pasangFormMasukan() {
  if (!dom.formMasukan) return;
  pulihkanDrafMasukan();
  dom.formMasukan.addEventListener('submit', kirimMasukanHandler);
  dom.masukanNama?.addEventListener('input', simpanDrafMasukan);
  dom.masukanIsi?.addEventListener('input', simpanDrafMasukan);
}

// Banner hanya boleh MUNCUL saat aplikasi dibuka (allowShow), agar tidak
// menggeser tombol di tengah latihan. Menyembunyikan boleh kapan saja.
function renderBackupReminder({ allowShow = false } = {}) {
  if (!dom.backupReminder) return;
  if (!allowShow && dom.backupReminder.hidden) return;
  const show = shouldShowBackupReminder(AppState);
  dom.backupReminder.hidden = !show;
  if (!show) return;

  const pernahEkspor = Boolean(AppState.terakhirEkspor);
  dom.backupReminderTitle.textContent = pernahEkspor
    ? 'Untuk orang tua: sudah 7 hari belum dicadangkan'
    : 'Untuk orang tua: simpan cadangan progres';
  dom.backupReminderText.textContent = pernahEkspor
    ? 'Simpan cadangan agar progres hafalan tidak hilang.'
    : 'Simpan cadangan agar progres di perangkat ini aman.';
}

function handleExportProgress() {
  SFX.playTap();
  try {
    const filename = exportProgressToFile(AppState);
    persistState();
    renderBackupReminder();
    showBackupFeedback(
      `Catatan hafalan berhasil disimpan ke file ${filename}.`,
      false
    );
  } catch {
    showBackupFeedback('Gagal menyimpan catatan hafalan ke file.', true);
  }
}

/* Sesi "Muraja'ah hari ini": uji ingatan ayat demi ayat (Lupa / Ingat). */
let sesi = null;
let ringkasanSesi = '';
let sebelumPengaturan = 'rak';
let sorotTajwidTimer = null;

// Satu-satunya tempat yang menentukan isi kartu; selalu dihitung dari state.
/** Surah untuk antrean murajaah: Juz 30 + surah lain yang punya progres. */
function surahUntukMurajaah() {
  const daftar = AppState.dataset?.surah ? [...AppState.dataset.surah] : [];
  const sudah = new Set(daftar.map((s) => s.id));
  for (const surahId of Object.keys(AppState.progress || {})) {
    if (sudah.has(surahId)) continue;
    const dimuat = AppState.luar.get(surahId);
    if (dimuat) {
      daftar.push(dimuat);
      sudah.add(surahId);
      continue;
    }
    const entri = cariSurahKatalog(surahId);
    if (!entri) continue;
    const jumlahAyat = Number(entri.jumlahAyat) || 0;
    if (jumlahAyat <= 0) continue;
    // Cukup daftar nomor ayat; teks surah dimuat saat ayatnya benar-benar dibuka.
    daftar.push({
      id: entri.id,
      nomor: entri.nomor,
      nama: entri.nama,
      jumlahAyat,
      ayat: Array.from({ length: jumlahAyat }, (_, i) => ({ nomor: i + 1 })),
    });
    sudah.add(surahId);
  }
  return daftar;
}

function renderKartuMurajaah() {
  if (!dom.kartuMurajaah || !AppState.dataset) return;
  const jumlah = sesi ? 0 : antreanHariIni(AppState.progress, surahUntukMurajaah()).length;

  dom.kartuMurajaah.hidden = Boolean(sesi) || (jumlah === 0 && !ringkasanSesi);
  dom.btnMulaiMurajaah.hidden = jumlah === 0;
  const menunggu =
    jumlah > BATAS_SESI
      ? `${jumlah} ayat menunggu · per sesi ${BATAS_SESI} ayat`
      : jumlah > 0
        ? `${jumlah} ayat menunggu diulang`
        : '';
  dom.kartuMurajaahJumlah.textContent = [ringkasanSesi, menunggu].filter(Boolean).join(' ');

}

// Mengakhiri sesi (selesai, keluar, atau pindah) dan memulihkan mode latihan semula.
/** @param pulihkan kembali ke surah, ayat, dan mode sebelum sesi */
function akhiriSesi({ pulihkan = true } = {}) {
  const { semula } = sesi;
  sesi = null;
  AppState.isUjiRevealed = false;
  if (pulihkan) Object.assign(AppState, semula);
  else if (AppState.mode === 'uji') AppState.mode = semula.mode;
  if (AppState.mode === 'susun') prepareSusunForCurrentAyah();
  else if (AppState.mode === 'potongan') prepareClozeForCurrentAyah(false);
  persistState();
}

function renderBarSesi() {
  if (sesi) {
    const item = sesi.antrean[sesi.posisi];
    // Pengguna berpindah sendiri: sesi berakhir, jawaban yang sudah ada tetap tersimpan.
    // Saat item gagal dimuat, "pindah" diukur dari posisi saat galat (bukan item antrean).
    const pindah = sesi.galat
      ? AppState.mode !== sesi.galatDi.mode ||
        AppState.activeSurahId !== sesi.galatDi.surahId ||
        AppState.activeAyahIndex !== sesi.galatDi.ayahIndex ||
        AppState.activeView !== sesi.galatDi.view
      : AppState.mode !== 'uji' ||
        AppState.activeSurahId !== item.surahId ||
        AppState.activeAyahIndex !== item.index;
    if (pindah) {
      akhiriSesi({ pulihkan: false });
      queueMicrotask(renderAll);
    }
  }
  dom.barSesi.hidden = !sesi;
  document.body.classList.toggle('sedang-murajaah', Boolean(sesi));
  if (!sesi) return;
  if (sesi.galat) {
    // Berkas surah gagal dimuat: tidak ada yang bisa dijawab, ayat tidak dihitung selesai.
    dom.barSesiInfo.textContent =
      'Ayat belum bisa dimuat. Sambungkan internet, lalu coba lagi.';
    dom.btnSesiLihat.textContent = 'Coba lagi';
    dom.btnSesiLihat.hidden = false;
    dom.btnSesiLupa.hidden = true;
    dom.btnSesiIngat.hidden = true;
    return;
  }
  dom.btnSesiLihat.textContent = 'Lihat ayat';
  dom.barSesiInfo.textContent = `Muraja'ah ${sesi.posisi + 1} dari ${sesi.antrean.length}`;
  dom.btnSesiLihat.hidden = AppState.isUjiRevealed;
  dom.btnSesiLupa.hidden = !AppState.isUjiRevealed;
  dom.btnSesiIngat.hidden = !AppState.isUjiRevealed;
}

async function tampilkanItemSesi() {
  const item = sesi.antrean[sesi.posisi];
  if (!item) return;
  // Surah di luar Juz 30 dimuat dari berkasnya (dari cache SW saat luring).
  if (!isJuz30Surah(item.surahId) && !AppState.luar.has(item.surahId)) {
    try {
      await muatSurahJelajah(item.surahId);
    } catch {
      // Berkas tidak tersedia (mis. luring dan belum pernah dibuka): tampilkan
      // pesan, jangan hitung ayat ini sebagai selesai.
      if (!sesi || sesi.antrean[sesi.posisi] !== item) return;
      sesi.galat = true;
      sesi.galatDi = {
        mode: AppState.mode,
        surahId: AppState.activeSurahId,
        ayahIndex: AppState.activeAyahIndex,
        view: AppState.activeView,
      };
      AppState.isUjiRevealed = false;
      renderAll();
      return;
    }
    if (!sesi || sesi.antrean[sesi.posisi] !== item) return;
  }
  AppState.activeSurahId = item.surahId;
  AppState.activeAyahIndex = item.index;
  AppState.mode = 'uji';
  AppState.selectedChunkIndex = null;
  AppState.isUjiRevealed = false;
  persistState();
  renderSurahSelector();
  setActiveView('latihan');
  renderAll();
  window.scrollTo({ top: 0 });
}

function mulaiSesi() {
  const antrean = antreanHariIni(AppState.progress, surahUntukMurajaah()).slice(0, BATAS_SESI);
  if (!antrean.length) return;
  SFX.playTap();
  ringkasanSesi = '';
  const { mode, activeSurahId, activeAyahIndex, ayatTerakhir } = AppState;
  sesi = {
    antrean,
    posisi: 0,
    ingat: 0,
    semula: { mode, activeSurahId, activeAyahIndex, ayatTerakhir },
    surahTuntas: null,
    galat: false,
  };
  tampilkanItemSesi();
}

function selesaikanSesi() {
  const { ingat, antrean, surahTuntas } = sesi;
  ringkasanSesi = `Selesai! ${ingat} dari ${antrean.length} ayat diingat.`;
  akhiriSesi();
  renderSurahSelector();
  renderAll();
  setActiveView('rak');
  SFX.playCelebration();
  // Cek ulang: ayat lain di surah ini bisa saja dijawab "Lupa" setelahnya.
  if (surahTuntas && isSurahCompleted(surahTuntas)) {
    selectSurah(surahTuntas.id);
    openCelebrationModal(surahTuntas);
  }
}

function jawabSesi(ingat) {
  if (!sesi || sesi.galat) return;
  const surah = getCurrentSurah();
  const ayah = getCurrentAyah();
  const tuntasSebelumnya = isSurahCompleted(surah);
  // Sama seperti tombol "Sudah Hafal": ayat ikut dihitung sebagai level selesai.
  if (ingat) markLevelCompleted(surah.id, ayah.nomor);
  setAyahProgress(surah.id, ayah.nomor, { status: ingat ? 'hafal' : 'ulang' });
  if (ingat) {
    // Satu-satunya cara menghapus catatan salah hari ini: dijawab "Ingat".
    AppState.salahHariIni = hapusSalahSusun(
      AppState.salahHariIni,
      makeLevelKey(surah.id, ayah.nomor)
    );
    persistState();
    sesi.ingat += 1;
    if (!tuntasSebelumnya && isSurahCompleted(surah)) sesi.surahTuntas = surah;
    SFX.playComplete();
  } else {
    SFX.playTap();
  }
  sesi.posisi += 1;
  if (sesi.posisi >= sesi.antrean.length) selesaikanSesi();
  else tampilkanItemSesi();
}

/** Tombol Beranda: buka ayat yang terakhir dibuka pengguna (state ayatTerakhir) di mode pilihan. */
async function bukaLatihanCepat(mode) {
  const target = AppState.ayatTerakhir;
  const id = typeof target?.surahId === 'string' && target.surahId ? target.surahId : 'an-nas';
  const kunciTarget = `${id}:${target?.index ?? ''}`;
  let surah = AppState.luar.get(id) || AppState.dataset?.byId?.get(id) || null;
  if (!surah && cariSurahKatalog(id)?.file) {
    try {
      surah = await muatSurahJelajah(id);
    } catch {
      surah = null;
    }
  }
  if (!surah) return;
  // Pengguna membuka ayat lain saat berkas masih dimuat: jangan tarik kembali.
  if (`${AppState.ayatTerakhir?.surahId}:${AppState.ayatTerakhir?.index ?? ''}` !== kunciTarget) return;
  const index =
    Number.isInteger(target?.index) && target.index >= 0 && target.index < surah.ayat.length
      ? target.index
      : 0;
  AppState.mode = mode;
  AppState.selectedChunkIndex = null;
  AppState.isUjiRevealed = false;
  selectSurah(surah.id, index);
  setActiveView('latihan');
  // Tombol "Dengar" di Beranda: satu ketukan langsung memutar ayat yang dibuka.
  if (mode === 'baca') await toggleDengar();
}

function bukaPengaturanTajwid() {
  if (AppState.activeView !== 'daftar') sebelumPengaturan = AppState.activeView;
  setActiveView('daftar');
  const baris = document.getElementById('setting-tajwid');
  if (!baris) return;
  baris.scrollIntoView({ block: 'center', behavior: 'instant' });
  baris.focus({ preventScroll: true });
  baris.classList.add('is-sorot');
  clearTimeout(sorotTajwidTimer);
  sorotTajwidTimer = setTimeout(() => baris.classList.remove('is-sorot'), 1600);
}

function setActiveView(viewName, { catatRiwayat = true } = {}) {
  hentikanAudio();
  hapusRekaman();
  if (viewName !== AppState.activeView) window.scrollTo({ top: 0, behavior: 'instant' });
  AppState.activeView = viewName;
  document.body.dataset.view = viewName;
  if (catatRiwayat) catatTampilan(viewName);

  dom.navLinks.forEach((link) => {
    if (link.dataset.view === viewName) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  });

  if (viewName === 'rak') {
    renderRakMushaf();
    renderKartuMurajaah();
    renderJuz();
  } else if (viewName === 'latihan') {
    gulirKeAyatAktif(dom.halamanGulir); // posisi baru bisa dihitung setelah tampil
  }
}

/** Tombol Kembali di HP membawa ke rak, bukan menutup aplikasi. Cukup satu entri riwayat. */
function catatTampilan(view) {
  if (window.history.state?.view) window.history.replaceState({ view }, '');
  else if (view !== 'rak') window.history.pushState({ view }, '');
}

function renderAll() {
  applyPreferencesToDOM();
  renderBackupReminder();
  renderKartuMurajaah();
  renderRakMushaf();
  renderSurahProgress();
  renderAyahCard();
  renderAyahGrid();
  renderResetControls();
  renderProfilCard();
}

/* ============================================================================
   7. Handler Interaksi Pengguna
   ============================================================================ */

function goToAyah(newIndex) {
  const surah = getCurrentSurah();
  if (!surah) return;
  hentikanAudio();
  hapusRekaman();
  const clamped = Math.max(0, Math.min(newIndex, surah.ayat.length - 1));
  AppState.activeAyahIndex = clamped;
  AppState.selectedChunkIndex = null;
  AppState.isUjiRevealed = false;

  if (AppState.mode === 'susun') {
    prepareSusunForCurrentAyah();
  } else if (AppState.mode === 'potongan') {
    prepareClozeForCurrentAyah(false);
  }

  persistState();
  renderSurahProgress();
  renderAyahCard();
  renderAyahGrid();
}

function setPracticeMode(newMode) {
  hentikanAudio();
  hapusRekaman();
  AppState.mode = newMode;
  AppState.selectedChunkIndex = null;
  AppState.isUjiRevealed = false;

  if (newMode === 'susun') {
    prepareSusunForCurrentAyah();
  } else if (newMode === 'potongan') {
    prepareClozeForCurrentAyah(false);
  }

  persistState();
  renderAyahCard();
}

function handleChunkTap(index) {
  SFX.playTap();
  if (AppState.mode === 'potongan' && AppState.concealedChunkIndices.has(index)) {
    if (AppState.revealedClozeIndices.has(index)) {
      AppState.revealedClozeIndices.delete(index);
      if (AppState.selectedChunkIndex === index) {
        AppState.selectedChunkIndex = null;
      }
    } else {
      AppState.revealedClozeIndices.add(index);
      AppState.selectedChunkIndex = index;
    }
  } else {
    AppState.selectedChunkIndex =
      AppState.selectedChunkIndex === index ? null : index;
  }

  const ayah = getCurrentAyah();
  if (ayah) renderChunksAndHint(ayah);
}

function selectSurah(surahId, ayahIndex = 0) {
  const surah = AppState.luar.get(surahId) || AppState.dataset?.byId?.get(surahId);
  if (!surah) return;
  hentikanAudio();
  hapusRekaman();

  AppState.activeSurahId = surahId;
  AppState.activeAyahIndex = ayahIndex;
  AppState.filter = 'semua';
  AppState.selectedChunkIndex = null;
  AppState.isUjiRevealed = false;
  AppState.confirmingReset = false;

  if (AppState.mode === 'susun') {
    prepareSusunForCurrentAyah();
  } else if (AppState.mode === 'potongan') {
    prepareClozeForCurrentAyah(false);
  }

  persistState();
  renderSurahSelector();
  renderAll();
}

function toggleAyahStatus(targetStatus) {
  const surah = getCurrentSurah();
  const ayah = getCurrentAyah();
  if (!surah || !ayah) return;

  const wasSurahComplete = isSurahCompleted(surah);
  const current = getAyahProgress(surah.id, ayah.nomor);
  const nextStatus = current.status === targetStatus ? 'belum' : targetStatus;

  if (nextStatus === 'hafal') {
    markLevelCompleted(surah.id, ayah.nomor);
  }
  setAyahProgress(surah.id, ayah.nomor, { status: nextStatus });

  const nowSurahComplete = nextStatus === 'hafal' && isSurahCompleted(surah);
  if (nowSurahComplete && !wasSurahComplete) {
    SFX.playCelebration();
  } else if (nextStatus === 'hafal') {
    SFX.playComplete();
  } else {
    SFX.playTap();
  }

  renderSurahProgress();
  renderAyahCard();
  renderAyahGrid();

  if (nowSurahComplete && !wasSurahComplete) {
    openCelebrationModal(surah);
  }
}

function incrementRepeat() {
  const surah = getCurrentSurah();
  const ayah = getCurrentAyah();
  if (!surah || !ayah) return;

  SFX.playTap();
  const current = getAyahProgress(surah.id, ayah.nomor);
  setAyahProgress(surah.id, ayah.nomor, { repeats: current.repeats + 1 });
  renderAyahCard();
}

function toggleTheme() {
  SFX.playTap();
  AppState.theme = AppState.theme === 'dark' ? 'light' : 'dark';
  persistState();
  applyPreferencesToDOM();
}

function toggleMute() {
  AppState.soundMuted = !AppState.soundMuted;
  persistState();
  applyPreferencesToDOM();
  if (!AppState.soundMuted) {
    SFX.playTap();
  }
}

async function handleImportFileSelected(event) {
  const file = event.target.files?.[0];
  event.target.value = '';
  if (!file) return;

  try {
    const text = await file.text();
    const restored = parseImportedProgress(text);
    hentikanAudio();

    AppState.activeSurahId = restored.activeSurahId;
    AppState.activeAyahIndex = restored.activeAyahIndex;
    AppState.ayatTerakhir = restored.ayatTerakhir;
    AppState.mode = restored.mode;
    AppState.showTranslation = restored.showTranslation;
    AppState.arabicSize = restored.arabicSize;
    AppState.arabicFont = restored.arabicFont;
    AppState.tajwidColors = restored.tajwidColors;
    AppState.presetAnak = restored.presetAnak;
    AppState.modeLengkap = restored.modeLengkap;
    AppState.theme = restored.theme;
    AppState.latar = restored.latar;
    AppState.latarTerbuka = [...restored.latarTerbuka];
    AppState.soundMuted = restored.soundMuted;
    AppState.surahSort = restored.surahSort || 'ramah-anak';
    AppState.periksaSusun = restored.periksaSusun === true;
    AppState.skor = restored.skor;
    AppState.levelSelesai = restored.levelSelesai;
    AppState.progress = restored.progress;
    // surahDiunduh sengaja tidak diambil: berkas surahnya ada di HP lama, bukan di HP ini.
    AppState.hariLatihan = [...restored.hariLatihan];
    AppState.salahHariIni = { ...restored.salahHariIni };
    AppState.susunTertunda = { ...restored.susunTertunda };
    ringkasanSesi = '';
    perbaruiLatarTerbuka();

    // Pastikan surah yang dipulihkan tersedia pada dataset saat ini
    if (AppState.dataset) {
      const surahExists = AppState.dataset.surah.some(
        (s) => s.id === AppState.activeSurahId
      );
      if (!surahExists) {
        AppState.activeSurahId = AppState.dataset.surah[0].id;
        AppState.activeAyahIndex = 0;
      }
    }

    if (AppState.mode === 'susun') {
      prepareSusunForCurrentAyah();
    } else if (AppState.mode === 'potongan') {
      prepareClozeForCurrentAyah(false);
    }

    persistState();
    renderSurahSelector();
    renderAll();

    showBackupFeedback(
      `Catatan hafalan berhasil dibuka kembali! Skor ${AppState.skor} · ${AppState.levelSelesai.length} ayat selesai.`,
      false
    );
  } catch (error) {
    showBackupFeedback(
      error instanceof Error
        ? error.message
        : 'Gagal membuka file catatan lama. Pastikan memilih file cadangan yang benar.',
      true
    );
  }
}

/**
 * Abaikan ketukan ganda yang jatuh ke tombol lain. Setelah satu ketukan, layar bisa
 * berganti sehingga tombol baru berada tepat di bawah jari dan ikut terpilih.
 * Ketukan cepat berulang pada tombol yang sama tetap berlaku.
 */
function cegahKetukanGandaSalahSasaran() {
  const JEDA_MS = 400;
  // Menyusun kata memang cepat: antar kata yang berbeda, hanya ketukan kilat yang ditahan.
  const JEDA_ANTAR_KATA_MS = 150;
  const kataBerbeda = (a, b) =>
    a?.matches('.option-word-btn') &&
    b?.matches('.option-word-btn') &&
    a.textContent !== b.textContent;
  const JARAK_PX = 30;
  let akhir = null;
  document.addEventListener(
    'click',
    (event) => {
      if (event.detail === 0) return; // papan ketik, pembaca layar, atau klik dari kode
      const tombol = event.target.closest('button');
      const ganda =
        akhir &&
        tombol !== akhir.tombol &&
        event.timeStamp - akhir.waktu <
          (kataBerbeda(akhir.tombol, tombol) ? JEDA_ANTAR_KATA_MS : JEDA_MS) &&
        Math.hypot(event.clientX - akhir.x, event.clientY - akhir.y) < JARAK_PX;
      if (ganda) {
        event.preventDefault();
        event.stopPropagation();
      }
      akhir = {
        tombol: ganda ? akhir.tombol : tombol,
        waktu: event.timeStamp,
        x: event.clientX,
        y: event.clientY,
      };
    },
    true
  );
}

function bindEvents() {
  cegahKetukanGandaSalahSasaran();
  bindAudio();

  // Rak "Hafalanku"
  dom.btnLanjut.addEventListener('click', () => bukaSurah(surahLanjut()));
  dom.btnSemuaSurah.addEventListener('click', () => {
    SFX.playTap();
    AppState.semuaSurahTampil = !AppState.semuaSurahTampil;
    renderRakMushaf();
  });

  // Beranda: daftar Juz
  dom.btnJuzKembali?.addEventListener('click', () => {
    SFX.playTap();
    AppState.juzAktif = null;
    renderSurahSelector();
    renderRakMushaf();
    renderJuz();
  });

  // Jelajah 30 Juz
  dom.btnJelajah?.addEventListener('click', () => {
    SFX.playTap();
    openJelajah();
  });
  dom.btnJelajahTutup?.addEventListener('click', () => {
    SFX.playTap();
    tutupJelajah();
  });
  dom.jelajahJuz?.addEventListener('change', () => {
    renderJelajah();
  });
  dom.jelajahModal?.addEventListener('click', (event) => {
    if (event.target === dom.jelajahModal) tutupJelajah();
  });

  dom.surahSortButtons.forEach((btn) => {
    btn.addEventListener('click', () => {
      SFX.playTap();
      AppState.surahSort = btn.dataset.sort;
      persistState();
      applyPreferencesToDOM();
      renderSurahSelector();
    });
  });

  // Mode Anak: Dampingi (Susun, Baca) atau Mandiri (+ Sembunyi, Uji), beserta tampilannya
  dom.latihanButtons.forEach((btn) => {
    btn.addEventListener('click', () => {
      SFX.playTap();
      pasangPreset(btn.dataset.lengkap === 'ya' ? 'mandiri' : 'dampingi');
    });
  });

  // Modal Selebrasi Selesai Surah
  dom.btnCelebrationNext?.addEventListener('click', async () => {
    SFX.playTap();
    const surah = getCurrentSurah();
    const nextSurah = surah ? getNextSurahUntuk(surah) : null;
    closeCelebrationModal();
    if (nextSurah) {
      await bukaSurah(
        nextSurah,
        isJuz30Surah(nextSurah.id) ? {} : { ayahIndex: 0 }
      );
    }
  });

  dom.btnCelebrationRepeat?.addEventListener('click', () => {
    SFX.playTap();
    closeCelebrationModal();
    AppState.activeAyahIndex = 0;
    AppState.mode = 'susun';
    prepareSusunForCurrentAyah({ segar: true });
    persistState();
    renderAll();
    setActiveView('latihan');
  });

  dom.btnCelebrationClose?.addEventListener('click', () => {
    SFX.playTap();
    closeCelebrationModal();
    setActiveView('rak');
  });

  dom.celebrationModal?.addEventListener('click', (event) => {
    if (event.target === dom.celebrationModal) {
      closeCelebrationModal();
    }
  });

  // Panduan awal: sekali tampil, bisa dibaca ulang lewat Pengaturan → Cara pakai
  dom.btnCaraPakai?.addEventListener('click', () => {
    SFX.playTap();
    openPengenalan();
  });

  dom.btnPengenalanLanjut?.addEventListener('click', () => {
    SFX.playTap();
    if (langkahPengenalan < PENGENALAN_SLIDES.length - 1) {
      langkahPengenalan += 1;
      renderPengenalan();
      dom.btnPengenalanLanjut.focus();
    } else {
      tutupPengenalan();
    }
  });

  dom.pengenalanPilihanButtons.forEach((btn) => {
    btn.addEventListener('click', () => {
      SFX.playTap();
      pasangPreset(btn.dataset.preset);
      langkahPengenalan = 1;
      renderPengenalan();
      dom.btnPengenalanLanjut?.focus();
    });
  });

  dom.btnPengenalanKembali?.addEventListener('click', () => {
    SFX.playTap();
    if (langkahPengenalan > 0) {
      langkahPengenalan -= 1;
      renderPengenalan();
      fokusPengenalan();
    }
  });

  dom.btnPengenalanLewati?.addEventListener('click', () => {
    SFX.playTap();
    tutupPengenalan();
  });

  dom.pengenalanModal?.addEventListener('click', (event) => {
    if (event.target === dom.pengenalanModal) {
      tutupPengenalan();
    }
  });

  // Tombol Mute / Unmute SFX di pojok kanan atas
  dom.btnMuteToggle?.addEventListener('click', toggleMute);

  // Navigasi tampilan. Mengetuk Pengaturan sekali lagi kembali ke tampilan sebelumnya.
  dom.navLinks.forEach((link) => {
    link.addEventListener('click', () => {
      SFX.playTap();
      const tujuan = link.dataset.view;
      if (tujuan === 'daftar' && AppState.activeView === 'daftar') {
        setActiveView(sebelumPengaturan);
        return;
      }
      if (tujuan === 'daftar') sebelumPengaturan = AppState.activeView;
      setActiveView(tujuan);
    });
  });

  window.addEventListener('popstate', (event) => {
    if (!AppState.dataset) return;
    tutupJelajah();
    tutupAudioModal();
    tutupPengenalan();
    closeCelebrationModal();
    if (sesi) {
      akhiriSesi();
      renderSurahSelector();
      renderAll();
    }
    setActiveView(event.state?.view || 'rak', { catatRiwayat: false });
  });

  // Pemilih mode latihan
  dom.modeButtons.forEach((btn) => {
    btn.addEventListener('click', () => {
      SFX.playTap();
      setPracticeMode(btn.dataset.mode);
    });
  });

  // MP-12: hidup/matikan "Periksa jawaban Susun" (hanya tampak di preset Mandiri)
  dom.periksaButtons.forEach((btn) => {
    btn.addEventListener('click', () => {
      SFX.playTap();
      AppState.periksaSusun = btn.dataset.periksa === 'ya';
      persistState();
      applyPreferencesToDOM();
      if (AppState.mode === 'susun') {
        prepareSusunForCurrentAyah({ segar: true });
        persistState();
        renderAyahCard();
      }
    });
  });

  dom.btnGamePeriksa?.addEventListener('click', () => periksaJawabanSusun());

  // Kontrol gameplay Susun Ayat
  dom.btnRestartLevel.addEventListener('click', () => {
    SFX.playTap();
    prepareSusunForCurrentAyah({ segar: true });
    persistState();
    renderAyahCard();
  });

  dom.btnGameRetry.addEventListener('click', () => {
    SFX.playTap();
    prepareSusunForCurrentAyah({ segar: true });
    persistState();
    renderAyahCard();
  });

  dom.btnGamePeek.addEventListener('click', () => {
    const surah = getCurrentSurah();
    if (AppState.game.status === 'won') {
      const hasNext = surah && AppState.activeAyahIndex < surah.ayat.length - 1;
      if (hasNext) {
        SFX.playTap();
        goToAyah(AppState.activeAyahIndex + 1);
      } else if (surah) {
        SFX.playCelebration();
        openCelebrationModal(surah);
      }
    } else {
      SFX.playTap();
      setPracticeMode('baca');
    }
  });

  // Tombol ulangi bacaan
  dom.btnRepeat.addEventListener('click', incrementRepeat);

  // Mode Uji Ayat: buka teks ayat
  dom.btnRevealAyah.addEventListener('click', () => {
    SFX.playTap();
    AppState.isUjiRevealed = true;
    const ayah = getCurrentAyah();
    if (ayah) renderChunksAndHint(ayah);
  });

  // Kontrol Mode Potongan
  dom.btnShuffleCloze.addEventListener('click', () => {
    SFX.playTap();
    prepareClozeForCurrentAyah(true);
    const ayah = getCurrentAyah();
    if (ayah) renderChunksAndHint(ayah);
  });

  dom.btnRevealAllChunks.addEventListener('click', () => {
    SFX.playTap();
    AppState.concealedChunkIndices.forEach((idx) =>
      AppState.revealedClozeIndices.add(idx)
    );
    const ayah = getCurrentAyah();
    if (ayah) renderChunksAndHint(ayah);
  });

  // Toggle terjemahan
  dom.btnToggleTranslation.addEventListener('click', () => {
    SFX.playTap();
    AppState.showTranslation = !AppState.showTranslation;
    persistState();
    renderAyahCard();
  });

  // Penilaian mandiri
  dom.btnMarkUlang.addEventListener('click', () => toggleAyahStatus('ulang'));
  dom.btnMarkHafal.addEventListener('click', () => toggleAyahStatus('hafal'));

  // Navigasi ayat
  dom.btnPrevAyah.addEventListener('click', () => {
    SFX.playTap();
    goToAyah(AppState.activeAyahIndex - 1);
  });
  dom.btnNextAyah.addEventListener('click', () => {
    SFX.playTap();
    goToAyah(AppState.activeAyahIndex + 1);
  });

  // Pilih surah dari panel samping (Juz 30 langsung, juz lain muat berkasnya)
  dom.surahSelect.addEventListener('change', async (event) => {
    SFX.playTap();
    const id = event.target.value;
    if (isJuz30Surah(id)) {
      selectSurah(id);
    } else {
      const entri = cariSurahKatalog(id);
      if (entri) await bukaSurah(entri);
    }
    if (getCurrentSurah()?.id !== id) renderSurahSelector();
  });

  // Filter daftar ayat
  dom.filterButtons.forEach((btn) => {
    btn.addEventListener('click', () => {
      SFX.playTap();
      AppState.filter = btn.dataset.filter;
      renderAyahGrid();
    });
  });

  // Ukuran huruf Arab
  dom.sizeButtons.forEach((btn) => {
    btn.addEventListener('click', () => {
      SFX.playTap();
      AppState.arabicSize = btn.dataset.size;
      persistState();
      applyPreferencesToDOM();
      gulirKeAyatAktif(dom.halamanGulir);
    });
  });

  // Gaya huruf Arab (Mushaf / Mudah dibaca)
  dom.fontButtons.forEach((btn) => {
    btn.addEventListener('click', () => {
      SFX.playTap();
      AppState.arabicFont = btn.dataset.font;
      persistState();
      applyPreferencesToDOM();
    });
  });

  // Warna tajwid aktif / mati
  dom.tajwidButtons.forEach((btn) => {
    btn.addEventListener('click', () => {
      SFX.playTap();
      AppState.tajwidColors = btn.dataset.tajwid === 'on';
      persistState();
      applyPreferencesToDOM();
      renderAyahCard();
    });
  });

  // Tema terang / gelap
  dom.btnThemePanel.addEventListener('click', toggleTheme);

  dom.petunjukTajwid?.addEventListener('click', () => {
    SFX.playTap();
    bukaPengaturanTajwid();
  });

  // Tombol besar Beranda: Dengar / Susun / Uji membuka ayat yang terakhir dibuka pengguna.
  dom.btnHomeLatihan.forEach((btn) => {
    btn.addEventListener('click', () => {
      SFX.playTap();
      bukaLatihanCepat(btn.dataset.modeLatihan);
    });
  });

  // Toast latar baru terbuka
  dom.btnToastLatarPasang?.addEventListener('click', () => {
    pasangLatar(dom.btnToastLatarPasang.dataset.latar);
    sembunyikanToastLatar();
  });
  dom.btnToastLatarTutup?.addEventListener('click', () => {
    SFX.playTap();
    sembunyikanToastLatar();
  });

  // Reset progres surah ini
  dom.btnResetProgress.addEventListener('click', () => {
    SFX.playTap();
    AppState.confirmingReset = true;
    renderResetControls();
  });

  dom.btnResetCancel.addEventListener('click', () => {
    SFX.playTap();
    AppState.confirmingReset = false;
    renderResetControls();
  });

  dom.btnResetConfirm.addEventListener('click', () => {
    SFX.playTap();
    const surah = getCurrentSurah();
    if (surah) {
      delete AppState.progress[surah.id];
      ringkasanSesi = '';
      const prefix = `${surah.id}:`;
      AppState.levelSelesai = AppState.levelSelesai.filter(
        (key) => !key.startsWith(prefix)
      );
      // Susunan tertunda surah ini ikut dibuang bersama progresnya.
      AppState.susunTertunda = Object.fromEntries(
        Object.entries(AppState.susunTertunda).filter(([key]) => !key.startsWith(prefix))
      );
      if (AppState.levelSelesai.length === 0) {
        AppState.skor = 0;
      }
      if (AppState.mode === 'susun') {
        prepareSusunForCurrentAyah({ segar: true });
      }
      persistState();
    }
    AppState.confirmingReset = false;
    renderAll();
  });

  // Ekspor & Impor Progres JSON
  dom.btnHalaman.addEventListener('click', () => {
    SFX.playTap();
    const terbuka = dom.halaman.classList.toggle('is-terbuka');
    dom.btnHalaman.textContent = terbuka ? 'Tutup halaman' : 'Buka halaman';
    dom.btnHalaman.setAttribute('aria-expanded', String(terbuka));
    gulirKeAyatAktif(dom.halamanGulir);
  });

  dom.btnMulaiMurajaah.addEventListener('click', mulaiSesi);
  dom.btnSesiLihat.addEventListener('click', () => {
    SFX.playTap();
    if (sesi?.galat) {
      sesi.galat = false;
      tampilkanItemSesi();
      return;
    }
    AppState.isUjiRevealed = true;
    renderChunksAndHint(getCurrentAyah());
  });
  // Keluar: jawaban yang sudah diberikan tetap tersimpan, mode semula dipulihkan.
  dom.btnSesiKeluar.addEventListener('click', () => {
    SFX.playTap();
    akhiriSesi();
    renderSurahSelector();
    renderAll();
    setActiveView('rak');
  });
  dom.btnSesiLupa.addEventListener('click', () => jawabSesi(false));
  dom.btnSesiIngat.addEventListener('click', () => jawabSesi(true));

  dom.btnExportProgress.addEventListener('click', handleExportProgress);
  dom.btnBackupReminderExport.addEventListener('click', handleExportProgress);
  dom.btnBagikan?.addEventListener('click', bagikanAplikasiHandler);
  dom.btnPengingatKalender?.addEventListener(
    'click',
    tambahPengingatKalenderHandler
  );
  pasangFormMasukan();

  dom.btnCloseBackupReminder.addEventListener('click', () => {
    SFX.playTap();
    dismissBackupReminder(AppState);
    persistState();
    renderBackupReminder();
  });

  dom.btnImportProgress.addEventListener('click', () => {
    SFX.playTap();
    dom.inputImportProgress.click();
  });

  dom.inputImportProgress.addEventListener('change', handleImportFileSelected);

  // Muat ulang jika terjadi galat jaringan
  dom.btnRetryLoad.addEventListener('click', () => {
    SFX.playTap();
    initializeDataset(true);
  });

  // Pintasan papan ketik
  window.addEventListener('keydown', (event) => {
    if (jebakFokusModal(event)) return;

    if (event.key === 'Escape') {
      if (dom.audioModal && !dom.audioModal.hidden) {
        tutupAudioModal();
        return;
      }
      if (dom.jelajahModal && !dom.jelajahModal.hidden) {
        tutupJelajah();
        return;
      }
      if (dom.pengenalanModal && !dom.pengenalanModal.hidden) {
        tutupPengenalan();
        return;
      }
      if (dom.celebrationModal && !dom.celebrationModal.hidden) {
        closeCelebrationModal();
        return;
      }
    }

    // Selama sesi muraja'ah, pintasan papan ketik dimatikan agar tidak mengubah status/ayat.
    if (sesi || AppState.activeView !== 'latihan') return;

    if (
      event.target instanceof HTMLSelectElement ||
      event.target instanceof HTMLInputElement ||
      event.target instanceof HTMLTextAreaElement ||
      !dom.iosInstallModal.hidden ||
      (dom.pengenalanModal && !dom.pengenalanModal.hidden) ||
      (dom.celebrationModal && !dom.celebrationModal.hidden)
    ) {
      return;
    }

    if (event.key === 'ArrowLeft') {
      goToAyah(AppState.activeAyahIndex - 1);
    } else if (event.key === 'ArrowRight') {
      goToAyah(AppState.activeAyahIndex + 1);
    } else if (event.key === ' ' && AppState.mode === 'uji' && !AppState.isUjiRevealed) {
      event.preventDefault();
      AppState.isUjiRevealed = true;
      const ayah = getCurrentAyah();
      if (ayah) renderChunksAndHint(ayah);
    } else if (event.key.toLowerCase() === 'r' && AppState.mode !== 'susun') {
      incrementRepeat();
    }
  });
}

/* ============================================================================
   8. Kontroler PWA (Service Worker, Install Prompt, iOS Guide, Status Offline)
   ============================================================================ */

// Service worker baru didaftarkan setelah Beranda selesai tampil, supaya
// precache-nya tidak berebut jalur dengan unduhan Beranda (muat pertama).
let berandaSiap = false;
let swSudahDijadwalkan = false;
let jadwalkanServiceWorker = null;

function tandaiBerandaSiap() {
  berandaSiap = true;
  if (jadwalkanServiceWorker) jadwalkanServiceWorker();
}

function initPWA() {
  const host = window.location.hostname || '';
  const isDevPreviewHost =
    host.startsWith('ais-dev-') || host === 'localhost' || host === '127.0.0.1';

  const setupServiceWorker = () => {
    if (!('serviceWorker' in navigator)) return;

    if (isDevPreviewHost) {
      const hadController = Boolean(navigator.serviceWorker.controller);
      navigator.serviceWorker
        .getRegistrations()
        .then((registrations) =>
          Promise.all(registrations.map((reg) => reg.unregister()))
        )
        .then(() => {
          if ('caches' in window) {
            return window.caches
              .keys()
              .then((keys) =>
                Promise.all(keys.map((key) => window.caches.delete(key)))
              );
          }
          return undefined;
        })
        .then(() => {
          if (!hadController) return;
          try {
            if (!window.sessionStorage.getItem('sw_dev_cleaned_v7')) {
              window.sessionStorage.setItem('sw_dev_cleaned_v7', '1');
              window.location.reload();
            }
          } catch {
            // Abaikan jika sessionStorage dibatasi di iframe
          }
        })
        .catch(() => {});
      return;
    }

    navigator.serviceWorker
      .register('./sw.js')
      .then((registration) => registration.update().catch(() => {}))
      .catch(() => {
        // Progressive enhancement
      });
  };

  const daftarkanSetelahBeranda = () => {
    if (swSudahDijadwalkan || !berandaSiap || document.readyState !== 'complete') return;
    swSudahDijadwalkan = true;
    if (typeof window.requestIdleCallback === 'function') {
      window.requestIdleCallback(() => window.setTimeout(setupServiceWorker, 0), {
        timeout: 2000,
      });
    } else {
      window.setTimeout(setupServiceWorker, 0);
    }
  };
  jadwalkanServiceWorker = daftarkanSetelahBeranda;
  if (document.readyState === 'complete') {
    daftarkanSetelahBeranda();
  } else {
    window.addEventListener('load', daftarkanSetelahBeranda, { once: true });
  }
  // Cadangan: bila Beranda tak pernah tampil (mis. dataset gagal dimuat),
  // service worker tetap didaftarkan agar aplikasi bisa dipakai luring.
  window.setTimeout(() => {
    berandaSiap = true;
    daftarkanSetelahBeranda();
  }, 8000);

  function syncOnlineStatus() {
    if (dom.offlineBanner) {
      dom.offlineBanner.hidden = navigator.onLine;
    }
  }
  syncOnlineStatus();
  window.addEventListener('online', syncOnlineStatus);
  window.addEventListener('offline', syncOnlineStatus);

  let isStandalone = false;
  try {
    isStandalone =
      window.matchMedia('(display-mode: standalone)').matches ||
      window.navigator.standalone === true;
  } catch {
    isStandalone = false;
  }

  const ua = window.navigator.userAgent.toLowerCase();
  const isIOS =
    /iphone|ipad|ipod/.test(ua) ||
    (window.navigator.platform === 'MacIntel' && window.navigator.maxTouchPoints > 1);

  let deferredPrompt = null;
  let sudahTerpasang = false;

  const panduanPasang = () =>
    isIOS
      ? {
          judul: 'Pasang di iPhone atau iPad',
          langkah: [
            'Ketuk tombol Bagikan (ikon kotak dengan panah ke atas).',
            'Gulir daftar menu, lalu pilih Tambah ke Layar Utama.',
            'Ketuk Tambah di sudut kanan atas.',
          ],
        }
      : {
          judul: 'Pasang di Android',
          langkah: [
            'Ketuk menu ⋮ di pojok kanan atas browser.',
            'Pilih Instal aplikasi atau Tambahkan ke layar utama.',
            'Ketuk Instal atau Tambahkan, lalu konfirmasi.',
          ],
        };

  function tutupIosInstallModal() {
    dom.iosInstallModal.hidden = true;
    pulihkanFokusModal();
  }

  const tombolInstall = [dom.btnInstallPwa, dom.btnInstallTop].filter(Boolean);

  function syncInstallButton() {
    // Tampil selama aplikasi belum terpasang, supaya ketukan apa pun selalu
    // memunculkan jendela pasang atau panduan.
    const tampil = !isStandalone && !sudahTerpasang;
    tombolInstall.forEach((tombol) => {
      tombol.hidden = !tampil;
    });
  }

  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault();
    deferredPrompt = event;
    syncInstallButton();
  });

  window.addEventListener('appinstalled', () => {
    deferredPrompt = null;
    sudahTerpasang = true;
    syncInstallButton();
  });

  function bukaPanduanPasang() {
    const panduan = panduanPasang();
    if (dom.iosModalTitle) dom.iosModalTitle.textContent = panduan.judul;
    if (dom.iosModalSteps) {
      dom.iosModalSteps.replaceChildren(
        ...panduan.langkah.map((teks) => {
          const li = document.createElement('li');
          li.textContent = teks;
          return li;
        })
      );
    }
    simpanFokusModal();
    dom.iosInstallModal.hidden = false;
    dom.btnCloseIosModal.focus();
  }

  const mintaPasang = async () => {
    const eventPasang = deferredPrompt;
    if (eventPasang) {
      // prompt() hanya boleh dipanggil sekali per event: kosongkan apa pun hasilnya.
      deferredPrompt = null;
      try {
        await eventPasang.prompt();
        await eventPasang.userChoice;
      } catch {
        // Abaikan; pengguna masih bisa memakai panduan pada ketukan berikutnya.
      }
      syncInstallButton();
      return;
    }
    bukaPanduanPasang();
  };
  tombolInstall.forEach((tombol) => tombol.addEventListener('click', mintaPasang));

  dom.btnCloseIosModal.addEventListener('click', () => {
    tutupIosInstallModal();
  });

  dom.iosInstallModal.addEventListener('click', (event) => {
    if (event.target === dom.iosInstallModal) {
      tutupIosInstallModal();
    }
  });

  window.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && !dom.iosInstallModal.hidden) {
      tutupIosInstallModal();
    }
  });

  syncInstallButton();
}

/* ============================================================================
   9. Bootstrap Aplikasi
   ============================================================================ */

async function initializeDataset(forceRefresh = false) {
  dom.statusScreen.hidden = false;
  dom.workspace.hidden = true;
  dom.btnRetryLoad.hidden = true;
  dom.statusMessage.textContent = 'Memuat dataset Juz 30...';

  try {
    const [dataset, katalog] = await Promise.all([
      DatasetLoader.loadAll({ forceRefresh }),
      DatasetLoader.loadCatalog({ forceRefresh }),
    ]);
    AppState.dataset = dataset;
    AppState.katalog = katalog;
    if (dom.btnJelajah) dom.btnJelajah.disabled = false;
    perbaruiLatarTerbuka();

    let hasActiveSurah = dataset.byId.has(AppState.activeSurahId);
    if (!hasActiveSurah) {
      const entri = cariSurahKatalog(AppState.activeSurahId);
      if (entri?.file) {
        try {
          const surah = await DatasetLoader.loadSurahFile(entri.file, { forceRefresh });
          AppState.luar.set(surah.id, surah);
          hasActiveSurah = true;
        } catch {
          // Kembali ke Juz 30; berkas Jelajah bisa dibuka lagi saat online.
        }
      }
    }
    if (!hasActiveSurah) {
      AppState.activeSurahId = dataset.surah[0].id;
      AppState.activeAyahIndex = 0;
    }

    sinkronkanSurahDiunduh();

    if (AppState.mode === 'susun') {
      prepareSusunForCurrentAyah();
    } else if (AppState.mode === 'potongan') {
      prepareClozeForCurrentAyah(false);
    }

    persistState();
    renderSurahSelector();
    renderAll();
    setActiveView('rak');
    renderBackupReminder({ allowShow: true });

    dom.statusScreen.hidden = true;
    dom.workspace.hidden = false;
    tandaiBerandaSiap();
    if (!AppState.pengenalanSelesai) openPengenalan();
    document.fonts?.ready.then(() => gulirKeAyatAktif(dom.halamanGulir));
  } catch (error) {
    dom.statusMessage.textContent =
      error instanceof Error
        ? error.message
        : 'Terjadi kesalahan saat memuat dataset Juz 30.';
    dom.btnRetryLoad.hidden = false;
    if (dom.btnJelajah) dom.btnJelajah.disabled = true;
  }
}

applyPreferencesToDOM();
renderTajwidLegend();
bindEvents();
pasangProfilEvents();
initPWA();
initializeDataset();
