/**
 * Hafalan Juz 30 — Aplikasi PWA Statis (Vanilla JS Murni)
 * Arsitektur modular ringan:
 * - storage.js     : Persistensi skor, level selesai, ayat terakhir, serta ekspor/impor JSON.
 * - DatasetLoader  : Memuat dan memvalidasi dataset JSON surah Juz 30.
 * - SusunAyatGame  : Gameplay menyusun baris ayat dari opsi kata acak dengan indikator nyawa.
 * - Renderer       : Memperbarui antarmuka DOM tanpa framework eksternal.
 * - PWAController  : Registrasi Service Worker, tombol pemasangan, dan indikator luring.
 */

import {
  dismissBackupReminder,
  exportProgressToFile,
  loadProgressState,
  makeLevelKey,
  parseImportedProgress,
  saveProgressState,
  shouldShowBackupReminder,
} from './storage.js';
import { SFX } from './sfx.js';
import { gulirKeAyatAktif, renderIsiHalaman, terbangkanAyat } from './halaman.js';
import { BATAS_SESI, antreanHariIni, jadwalkan } from './murajaah.js';
import {
  TAJWEED_RULES,
  HIGHLIGHT_SUPPORTED,
  clippedRuns,
  dominantClass,
  indexChunkOffsets,
} from './tajwid.js';

const DATASET_URLS = [
  './data/juz30-sample.json',
  './data/juz30-tengah.json',
  './data/juz30-ramah-anak.json',
];
const MAX_LIVES = 3;
const POINTS_PER_WORD = 10;
const BONUS_PERFECT = 25;
const BONUS_STANDARD = 15;

/**
 * Katalog lengkap 37 surah Juz 30 (Surah 78 An-Naba' s.d. Surah 114 An-Nas)
 * untuk tampilan daftar pilih surat sesuai Mushaf maupun Paling Pendek / Ramah Anak.
 */
const JUZ30_CATALOG = [
  { id: 'an-naba', nomor: 78, nama: "An-Naba'", namaArab: 'النَّبَإِ', jumlahAyat: 40, golongan: 'Makkiyah', artiNama: 'Berita Besar' },
  { id: 'an-naziat', nomor: 79, nama: "An-Nazi'at", namaArab: 'النَّازِعَاتِ', jumlahAyat: 46, golongan: 'Makkiyah', artiNama: 'Malaikat yang Mencabut' },
  { id: 'abasa', nomor: 80, nama: "'Abasa", namaArab: 'عَبَسَ', jumlahAyat: 42, golongan: 'Makkiyah', artiNama: 'Ia Bermuka Masam' },
  { id: 'at-takwir', nomor: 81, nama: 'At-Takwir', namaArab: 'التَّكْوِيرِ', jumlahAyat: 29, golongan: 'Makkiyah', artiNama: 'Menggulung' },
  { id: 'al-infitar', nomor: 82, nama: 'Al-Infitar', namaArab: 'الِانْفِطَارِ', jumlahAyat: 19, golongan: 'Makkiyah', artiNama: 'Terbelah' },
  { id: 'al-muthaffifin', nomor: 83, nama: 'Al-Muthaffifin', namaArab: 'الْمُطَفِّفِينَ', jumlahAyat: 36, golongan: 'Makkiyah', artiNama: 'Orang-Orang yang Curang' },
  { id: 'al-insyiqaq', nomor: 84, nama: 'Al-Insyiqaq', namaArab: 'الِانْشِقَاقِ', jumlahAyat: 25, golongan: 'Makkiyah', artiNama: 'Terbelah' },
  { id: 'al-buruj', nomor: 85, nama: 'Al-Buruj', namaArab: 'الْبُرُوجِ', jumlahAyat: 22, golongan: 'Makkiyah', artiNama: 'Gugusan Bintang' },
  { id: 'at-tariq', nomor: 86, nama: 'At-Tariq', namaArab: 'الطَّارِقِ', jumlahAyat: 17, golongan: 'Makkiyah', artiNama: 'Yang Datang di Malam Hari' },
  { id: 'al-ala', nomor: 87, nama: "Al-A'la", namaArab: 'الْأَعْلَىٰ', jumlahAyat: 19, golongan: 'Makkiyah', artiNama: 'Yang Paling Tinggi' },
  { id: 'al-ghasyiyah', nomor: 88, nama: 'Al-Ghasyiyah', namaArab: 'الْغَاشِيَةِ', jumlahAyat: 26, golongan: 'Makkiyah', artiNama: 'Hari Pembalasan' },
  { id: 'al-fajr', nomor: 89, nama: 'Al-Fajr', namaArab: 'الْفَجْرِ', jumlahAyat: 30, golongan: 'Makkiyah', artiNama: 'Fajar' },
  { id: 'al-balad', nomor: 90, nama: 'Al-Balad', namaArab: 'الْبَلَدِ', jumlahAyat: 20, golongan: 'Makkiyah', artiNama: 'Negeri' },
  { id: 'asy-syams', nomor: 91, nama: 'Asy-Syams', namaArab: 'الشَّمْسِ', jumlahAyat: 15, golongan: 'Makkiyah', artiNama: 'Matahari' },
  { id: 'al-lail', nomor: 92, nama: 'Al-Lail', namaArab: 'اللَّيْلِ', jumlahAyat: 21, golongan: 'Makkiyah', artiNama: 'Malam' },
  { id: 'ad-duha', nomor: 93, nama: 'Ad-Duha', namaArab: 'الضُّحَىٰ', jumlahAyat: 11, golongan: 'Makkiyah', artiNama: 'Waktu Duha' },
  { id: 'al-insyirah', nomor: 94, nama: 'Al-Insyirah', namaArab: 'الشَّرْحِ', jumlahAyat: 8, golongan: 'Makkiyah', artiNama: 'Kelapangan' },
  { id: 'at-tin', nomor: 95, nama: 'At-Tin', namaArab: 'التِّينِ', jumlahAyat: 8, golongan: 'Makkiyah', artiNama: 'Buah Tin' },
  { id: 'al-alaq', nomor: 96, nama: "Al-'Alaq", namaArab: 'الْعَلَقِ', jumlahAyat: 19, golongan: 'Makkiyah', artiNama: 'Segumpal Darah' },
  { id: 'al-qadr', nomor: 97, nama: 'Al-Qadr', namaArab: 'الْقَدْرِ', jumlahAyat: 5, golongan: 'Makkiyah', artiNama: 'Kemuliaan' },
  { id: 'al-bayyinah', nomor: 98, nama: 'Al-Bayyinah', namaArab: 'الْبَيِّنَةِ', jumlahAyat: 8, golongan: 'Madaniyah', artiNama: 'Bukti yang Nyata' },
  { id: 'az-zalzalah', nomor: 99, nama: 'Az-Zalzalah', namaArab: 'الزَّلْزَلَةِ', jumlahAyat: 8, golongan: 'Madaniyah', artiNama: 'Kegoncangan' },
  { id: 'al-adiyat', nomor: 100, nama: "Al-'Adiyat", namaArab: 'الْعَادِيَاتِ', jumlahAyat: 11, golongan: 'Makkiyah', artiNama: 'Kuda Perang yang Berlari Kencang' },
  { id: 'al-qariah', nomor: 101, nama: "Al-Qari'ah", namaArab: 'الْقَارِعَةِ', jumlahAyat: 11, golongan: 'Makkiyah', artiNama: 'Hari Kiamat' },
  { id: 'at-takatsur', nomor: 102, nama: 'At-Takatsur', namaArab: 'التَّكَاثُرِ', jumlahAyat: 8, golongan: 'Makkiyah', artiNama: 'Bermegah-Megahan' },
  { id: 'al-asr', nomor: 103, nama: "Al-'Asr", namaArab: 'الْعَصْرِ', jumlahAyat: 3, golongan: 'Makkiyah', artiNama: 'Masa' },
  { id: 'al-humazah', nomor: 104, nama: 'Al-Humazah', namaArab: 'الْهُمَزَةِ', jumlahAyat: 9, golongan: 'Makkiyah', artiNama: 'Pengumpat' },
  { id: 'al-fil', nomor: 105, nama: 'Al-Fil', namaArab: 'الْفِيلِ', jumlahAyat: 5, golongan: 'Makkiyah', artiNama: 'Gajah' },
  { id: 'quraisy', nomor: 106, nama: 'Quraisy', namaArab: 'قُرَيْشٍ', jumlahAyat: 4, golongan: 'Makkiyah', artiNama: 'Suku Quraisy' },
  { id: 'al-maun', nomor: 107, nama: "Al-Ma'un", namaArab: 'الْمَاعُونِ', jumlahAyat: 7, golongan: 'Makkiyah', artiNama: 'Barang-Barang yang Berguna' },
  { id: 'al-kautsar', nomor: 108, nama: 'Al-Kautsar', namaArab: 'الْكَوْثَرِ', jumlahAyat: 3, golongan: 'Makkiyah', artiNama: 'Nikmat yang Berlimpah' },
  { id: 'al-kafirun', nomor: 109, nama: 'Al-Kafirun', namaArab: 'الْكَافِرُونَ', jumlahAyat: 6, golongan: 'Makkiyah', artiNama: 'Orang-Orang Kafir' },
  { id: 'an-nasr', nomor: 110, nama: 'An-Nasr', namaArab: 'النَّصْرِ', jumlahAyat: 3, golongan: 'Madaniyah', artiNama: 'Pertolongan' },
  { id: 'al-lahab', nomor: 111, nama: 'Al-Lahab', namaArab: 'الْمَسَدِ', jumlahAyat: 5, golongan: 'Makkiyah', artiNama: 'Gejolak Api' },
  { id: 'al-ikhlas', nomor: 112, nama: 'Al-Ikhlas', namaArab: 'الْإِخْلَاصِ', jumlahAyat: 4, golongan: 'Makkiyah', artiNama: 'Memurnikan Keesaan Allah' },
  { id: 'al-falaq', nomor: 113, nama: 'Al-Falaq', namaArab: 'الْفَلَقِ', jumlahAyat: 5, golongan: 'Makkiyah', artiNama: 'Waktu Subuh' },
  { id: 'an-nas', nomor: 114, nama: 'An-Nas', namaArab: 'النَّاسِ', jumlahAyat: 6, golongan: 'Makkiyah', artiNama: 'Manusia' },
];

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

  return { loadAll };
})();

/* ============================================================================
   3. Inisialisasi State Aplikasi (Sinkron Otomatis dengan storage.js)
   ============================================================================ */

const persisted = loadProgressState();

const AppState = {
  dataset: null,
  activeSurahId: persisted.activeSurahId,
  activeAyahIndex: persisted.activeAyahIndex,
  ayatTerakhir: persisted.ayatTerakhir,
  mode: persisted.mode, // 'susun' | 'baca' | 'potongan' | 'uji'
  filter: 'semua', // 'semua' | 'belum' | 'ulang' | 'hafal'
  activeView: 'latihan', // 'latihan' | 'daftar'
  showTranslation: persisted.showTranslation,
  arabicSize: persisted.arabicSize,
  arabicFont: persisted.arabicFont,
  tajwidColors: persisted.tajwidColors,
  theme: persisted.theme,
  soundMuted: persisted.soundMuted,
  surahSort: persisted.surahSort || 'ramah-anak', // 'mushaf' | 'ramah-anak'
  skor: persisted.skor,
  levelSelesai: persisted.levelSelesai,
  progress: persisted.progress,
  terakhirEkspor: persisted.terakhirEkspor,
  pengingatCadanganDitutup: persisted.pengingatCadanganDitutup,

  // State gameplay interaktif Susun Ayat
  game: {
    placedCount: 0,
    lives: MAX_LIVES,
    status: 'playing', // 'playing' | 'won' | 'failed'
    options: [], // Array<{ id: string, arab: string, isDistractor: boolean, used: boolean }>
    feedbackText: 'Ketuk potongan kata pertama yang tepat di bawah ini.',
    feedbackType: 'neutral', // 'neutral' | 'correct' | 'wrong' | 'complete'
    wrongOptionId: null,
  },

  // State interaksi mode baca / potongan / uji
  selectedChunkIndex: null,
  concealedChunkIndices: new Set(),
  revealedClozeIndices: new Set(),
  isUjiRevealed: false,
  confirmingReset: false,
};

function persistState() {
  const surah = getCurrentSurah();
  const ayah = getCurrentAyah();
  if (surah && ayah) {
    AppState.ayatTerakhir = {
      surahId: surah.id,
      nomor: ayah.nomor,
      index: AppState.activeAyahIndex,
    };
  }
  saveProgressState(sesi ? { ...AppState, mode: sesi.modeSemula } : AppState);
}

function getCurrentSurah() {
  if (!AppState.dataset) return null;
  return (
    AppState.dataset.surah.find((s) => s.id === AppState.activeSurahId) ||
    AppState.dataset.surah[0]
  );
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

function setAyahProgress(surahId, ayahNomor, patch) {
  if (!AppState.progress[surahId]) {
    AppState.progress[surahId] = {};
  }
  const current = getAyahProgress(surahId, ayahNomor);
  AppState.progress[surahId][String(ayahNomor)] = {
    ...current,
    ...patch,
    // Setiap kali ayat ditandai hafal/ulang, jadwal muraja'ah diperbarui.
    ...(patch.status === 'hafal' || patch.status === 'ulang'
      ? jadwalkan(current, patch.status === 'hafal')
      : {}),
  };
  persistState();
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

function prepareSusunForCurrentAyah() {
  const surah = getCurrentSurah();
  const ayah = getCurrentAyah();
  if (!surah || !ayah) return;

  AppState.game = {
    placedCount: 0,
    lives: MAX_LIVES,
    status: 'playing',
    options: buildOptionsForAyah(surah, ayah),
    feedbackText: 'Ketuk potongan kata pertama yang tepat di bawah ini.',
    feedbackType: 'neutral',
    wrongOptionId: null,
  };
}

function handleGameOptionTap(optionId) {
  const surah = getCurrentSurah();
  const ayah = getCurrentAyah();
  if (!surah || !ayah || AppState.game.status !== 'playing') return;

  const option = AppState.game.options.find((item) => item.id === optionId);
  if (!option || option.used) return;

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
      const wasSurahComplete = isSurahCompleted(surah);
      const isLastAyahInSurah = AppState.activeAyahIndex >= surah.ayat.length - 1;
      const bonus = AppState.game.lives === MAX_LIVES ? BONUS_PERFECT : BONUS_STANDARD;
      AppState.skor += bonus;
      AppState.game.status = 'won';
      AppState.game.feedbackType = 'complete';
      AppState.game.feedbackText =
        AppState.game.lives === MAX_LIVES
          ? `Masya Allah! Ayat ${ayah.nomor} lengkap tanpa salah (+${bonus} poin bonus).`
          : `Alhamdulillah! Ayat ${ayah.nomor} berhasil disusun (+${bonus} poin bonus).`;

      markLevelCompleted(surah.id, ayah.nomor);
      setAyahProgress(surah.id, ayah.nomor, { status: 'hafal' });

      const nowSurahComplete = isSurahCompleted(surah);
      if (nowSurahComplete && (!wasSurahComplete || isLastAyahInSurah)) {
        shouldCelebrateSurah = true;
        SFX.playCelebration();
      } else {
        SFX.playComplete();
      }
    } else {
      AppState.game.feedbackType = 'correct';
      AppState.game.feedbackText = `Tepat! +${POINTS_PER_WORD} poin. Pilih potongan kata berikutnya.`;
      persistState();
      SFX.playCorrect();
    }
  } else {
    // Jawaban salah: kurangi nyawa/hati
    AppState.game.lives = Math.max(0, AppState.game.lives - 1);
    AppState.game.wrongOptionId = option.id;
    AppState.game.feedbackType = 'wrong';
    SFX.playWrong();

    if (AppState.game.lives <= 0) {
      AppState.game.status = 'failed';
      AppState.game.feedbackText =
        "Nyawa habis. Coba susun ulang ayat ini atau lihat ayat penuh untuk muraja'ah.";
      const currentProgress = getAyahProgress(surah.id, ayah.nomor);
      if (currentProgress.status !== 'hafal') {
        setAyahProgress(surah.id, ayah.nomor, { status: 'ulang' });
      }
    } else {
      AppState.game.feedbackText = `Kurang tepat — coba potongan lainnya. Sisa nyawa: ${AppState.game.lives}.`;
    }
  }

  const asal = dom.assemblyLine.getBoundingClientRect();
  renderSurahProgress();
  renderAyahCard();
  renderAyahGrid();

  if (AppState.game.status !== 'won') return;
  const gulirSebelum = window.scrollY;
  dom.halaman.scrollIntoView({ block: 'nearest', behavior: 'instant' });
  asal.y += gulirSebelum - window.scrollY;
  terbangkanAyat(dom.halamanGulir, asal).then(() => {
    if (shouldCelebrateSurah && getCurrentSurah() === surah) openCelebrationModal(surah);
  });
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

  btnOpenSurahPicker: document.getElementById('btn-open-surah-picker'),
  navLinks: document.querySelectorAll('.nav-link'),
  btnMuteToggle: document.getElementById('btn-mute-toggle'),
  iconSoundOn: document.getElementById('icon-sound-on'),
  iconSoundOff: document.getElementById('icon-sound-off'),
  btnInstallPwa: document.getElementById('btn-install-pwa'),
  btnThemeHeader: document.getElementById('btn-theme-header'),
  themeHeaderLabel: document.getElementById('theme-header-label'),

  surahTitle: document.getElementById('surah-title'),
  surahMeta: document.getElementById('surah-meta'),
  surahArabicName: document.getElementById('surah-arabic-name'),
  scoreSummary: document.getElementById('score-summary'),
  levelsSummary: document.getElementById('levels-summary'),
  lastAyahSummary: document.getElementById('last-ayah-summary'),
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

  // Susun Ayat Gameplay DOM
  susunStage: document.getElementById('susun-stage'),
  assemblyStep: document.getElementById('assembly-step'),
  assemblyLine: document.getElementById('assembly-line'),
  gameFeedback: document.getElementById('game-feedback'),
  gameFeedbackText: document.getElementById('game-feedback-text'),
  btnRestartLevel: document.getElementById('btn-restart-level'),
  optionsSection: document.getElementById('options-section'),
  optionsBank: document.getElementById('options-bank'),
  gameOutcomeBar: document.getElementById('game-outcome-bar'),
  btnGameRetry: document.getElementById('btn-game-retry'),
  btnGamePeek: document.getElementById('btn-game-peek'),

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

  btnMarkUlang: document.getElementById('btn-mark-ulang'),
  btnMarkHafal: document.getElementById('btn-mark-hafal'),
  btnPrevAyah: document.getElementById('btn-prev-ayah'),
  btnNextAyah: document.getElementById('btn-next-ayah'),

  surahSelect: document.getElementById('surah-select'),
  filterButtons: document.querySelectorAll('.filter-btn'),
  ayahGrid: document.getElementById('ayah-grid'),
  ayahGridEmpty: document.getElementById('ayah-grid-empty'),

  sizeButtons: document.querySelectorAll('.size-btn[data-size]'),
  fontButtons: document.querySelectorAll('.font-btn'),
  tajwidButtons: document.querySelectorAll('.tajwid-btn'),
  tajwidLegendList: document.getElementById('tajwid-legend-list'),
  btnThemePanel: document.getElementById('btn-theme-panel'),
  btnResetProgress: document.getElementById('btn-reset-progress'),
  btnResetConfirm: document.getElementById('btn-reset-confirm'),
  btnResetCancel: document.getElementById('btn-reset-cancel'),

  // Backup Export / Import DOM
  btnExportProgress: document.getElementById('btn-export-progress'),
  btnImportProgress: document.getElementById('btn-import-progress'),
  inputImportProgress: document.getElementById('input-import-progress'),
  backupFeedback: document.getElementById('backup-feedback'),
  halaman: document.getElementById('halaman-mushaf'),
  halamanJudul: document.getElementById('halaman-judul'),
  halamanBismillah: document.getElementById('halaman-bismillah'),
  halamanGulir: document.getElementById('halaman-gulir'),
  halamanIsi: document.getElementById('halaman-isi'),
  halamanInfo: document.getElementById('halaman-info'),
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
  iosInstallModal: document.getElementById('ios-install-modal'),
  btnCloseIosModal: document.getElementById('btn-close-ios-modal'),

  // Modal Pilih Surat Juz 30
  surahModal: document.getElementById('surah-modal'),
  btnCloseSurahModal: document.getElementById('btn-close-surah-modal'),
  surahSortButtons: document.querySelectorAll('.surah-sort-btn'),
  surahPickerList: document.getElementById('surah-picker-list'),

  // Modal Selebrasi Selesai Surah
  celebrationModal: document.getElementById('celebration-modal'),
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

function applyPreferencesToDOM() {
  dom.html.dataset.theme = AppState.theme;
  dom.html.dataset.arabicSize = AppState.arabicSize;
  dom.html.dataset.arabicFont = AppState.arabicFont;

  const isDark = AppState.theme === 'dark';
  if (dom.themeColorMeta) {
    dom.themeColorMeta.setAttribute('content', isDark ? '#0F1614' : '#0F6B52');
  }
  dom.themeHeaderLabel.textContent = isDark ? 'Mode Terang' : 'Mode Gelap';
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

function renderSurahSelector() {
  const surahs = getOrderedPlayableSurahs(AppState.surahSort);
  dom.surahSelect.innerHTML = '';

  surahs.forEach((surah) => {
    const option = document.createElement('option');
    option.value = surah.id;
    option.textContent = `${surah.nomor}. Surah ${surah.nama} (${surah.jumlahAyat} ayat)`;
    option.selected = surah.id === AppState.activeSurahId;
    dom.surahSelect.appendChild(option);
  });
}

// Cincin progres hafalan (dekoratif; angkanya sudah ditulis di baris meta).
// Memakai atribut SVG, bukan style inline, agar lolos CSP `style-src 'self'`.
function createProgressRing(ratio) {
  const percent = Math.round(Math.min(Math.max(ratio, 0), 1) * 100);
  const NS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('class', 'progress-ring');
  svg.setAttribute('viewBox', '0 0 44 44');
  svg.setAttribute('aria-hidden', 'true');

  const addCircle = (className) => {
    const circle = document.createElementNS(NS, 'circle');
    circle.setAttribute('class', className);
    circle.setAttribute('cx', '22');
    circle.setAttribute('cy', '22');
    circle.setAttribute('r', '20');
    circle.setAttribute('pathLength', '100');
    svg.appendChild(circle);
    return circle;
  };

  addCircle('progress-ring-track');
  if (percent > 0) {
    addCircle('progress-ring-value').setAttribute('stroke-dasharray', `${percent} 100`);
  }
  return svg;
}

function renderSurahModalList() {
  if (!dom.surahPickerList) return;

  dom.surahSortButtons.forEach((btn) => {
    const active = btn.dataset.sort === AppState.surahSort;
    btn.classList.toggle('is-active', active);
    btn.setAttribute('aria-selected', String(active));
  });

  const sortedCatalog = [...JUZ30_CATALOG].sort((a, b) =>
    AppState.surahSort === 'ramah-anak' ? b.nomor - a.nomor : a.nomor - b.nomor
  );

  dom.surahPickerList.innerHTML = '';

  sortedCatalog.forEach((item) => {
    const loadedSurah = AppState.dataset?.byId?.get(item.id) || null;
    if (!loadedSurah) return;

    const isCurrent = item.id === AppState.activeSurahId;
    const hafalCount = getSurahHafalCount(loadedSurah);
    const isDone = hafalCount >= item.jumlahAyat;

    const rowBtn = document.createElement('button');
    rowBtn.type = 'button';
    rowBtn.className = 'surah-item';
    rowBtn.setAttribute('role', 'listitem');
    if (isCurrent) rowBtn.classList.add('is-active');
    if (isDone) rowBtn.classList.add('is-completed');

    const left = document.createElement('div');
    left.className = 'surah-item-left';

    const numBox = document.createElement('span');
    numBox.className = 'surah-item-num tabular-nums';
    numBox.textContent = String(item.nomor);
    numBox.prepend(createProgressRing(hafalCount / item.jumlahAyat));

    const textCol = document.createElement('div');
    textCol.className = 'surah-item-text';

    const latinName = document.createElement('span');
    latinName.className = 'surah-item-latin';
    latinName.textContent = item.nama;

    const metaLine = document.createElement('span');
    metaLine.className = 'surah-item-meta tabular-nums';
    if (isDone) {
      metaLine.textContent = `${item.jumlahAyat} Ayat · Selesai ✓`;
      metaLine.classList.add('is-done');
    } else if (hafalCount > 0) {
      metaLine.textContent = `${item.jumlahAyat} Ayat · ${hafalCount}/${item.jumlahAyat} hafal`;
    } else {
      metaLine.textContent = `${item.jumlahAyat} Ayat · ${item.artiNama}`;
    }

    textCol.append(latinName, metaLine);
    left.append(numBox, textCol);

    const arabSpan = document.createElement('span');
    arabSpan.className = 'surah-item-arab';
    arabSpan.setAttribute('lang', 'ar');
    arabSpan.setAttribute('dir', 'rtl');
    arabSpan.textContent = item.namaArab;

    rowBtn.append(left, arabSpan);

    rowBtn.addEventListener('click', () => {
      SFX.playTap();
      selectSurah(item.id);
      closeSurahModal();
    });

    dom.surahPickerList.appendChild(rowBtn);
  });
}

function openSurahModal() {
  if (!dom.surahModal) return;
  renderSurahModalList();
  dom.surahModal.hidden = false;
  dom.btnCloseSurahModal?.focus();
}

function closeSurahModal() {
  if (!dom.surahModal) return;
  dom.surahModal.hidden = true;
  dom.btnOpenSurahPicker?.focus();
}

function openCelebrationModal(surah) {
  if (!dom.celebrationModal || !surah) return;
  const nextSurah = getNextPlayableSurah(surah.id);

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

  dom.celebrationModal.hidden = false;
  (nextSurah ? dom.btnCelebrationNext : dom.btnCelebrationRepeat)?.focus();
}

function closeCelebrationModal() {
  if (!dom.celebrationModal) return;
  dom.celebrationModal.hidden = true;
}

function renderSurahProgress() {
  const surah = getCurrentSurah();
  const ayah = getCurrentAyah();
  if (!surah || !ayah) return;

  dom.surahTitle.textContent = `Surah ${surah.nama}`;
  dom.surahMeta.textContent = `Surah ke-${surah.nomor} · ${surah.golongan} · ${surah.jumlahAyat} Ayat · ${surah.artiNama}`;
  dom.surahArabicName.textContent = `سُورَةُ ${surah.namaArab}`;

  let hafalCount = 0;
  let levelsDoneInSurah = 0;
  for (const item of surah.ayat) {
    if (getAyahProgress(surah.id, item.nomor).status === 'hafal') {
      hafalCount += 1;
    }
    if (AppState.levelSelesai.includes(makeLevelKey(surah.id, item.nomor))) {
      levelsDoneInSurah += 1;
    }
  }

  const total = surah.ayat.length;
  const pct = total > 0 ? Math.round((hafalCount / total) * 100) : 0;

  dom.scoreSummary.textContent = `Skor: ${AppState.skor}`;
  dom.levelsSummary.textContent = `Level selesai: ${levelsDoneInSurah} / ${total}`;
  dom.lastAyahSummary.textContent = `Terakhir: Ayat ${AppState.ayatTerakhir?.nomor || ayah.nomor}`;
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
  const { placedCount, lives, status, options, feedbackText, feedbackType, wrongOptionId } =
    AppState.game;
  const totalChunks = ayah.potongan.length;
  dom.susunStage.dataset.status = status;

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
    if (i < placedCount) {
      const span = document.createElement('span');
      span.className = 'placed-word';
      renderArabicWithTajweed(span, ayah.potongan[i].arab, ayah.potongan[i].start, ayah);
      dom.assemblyLine.appendChild(span);
    } else {
      const slot = document.createElement('span');
      slot.className = 'slot-blank';
      if (i === placedCount && status === 'playing') {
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
        btn.classList.add('is-wrong-flash');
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

  // Tombol Aksi Saat Selesai atau Nyawa Habis
  const hasOutcome = status === 'won' || status === 'failed';
  dom.gameOutcomeBar.hidden = !hasOutcome;

  if (status === 'failed') {
    dom.btnGameRetry.textContent = 'Coba Lagi';
    dom.btnGamePeek.textContent = 'Lihat Ayat Penuh';
    dom.btnGamePeek.disabled = false;
  } else if (status === 'won') {
    const hasNext = AppState.activeAyahIndex < surah.ayat.length - 1;
    dom.btnGameRetry.textContent = 'Ulangi Susun';
    dom.btnGamePeek.textContent = hasNext
      ? 'Lanjut Ayat Berikutnya'
      : 'Lihat Pencapaian';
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

/* Halaman mushaf di mode Susun: ayat yang selesai disusun "ditulis" di sini. */
function renderHalaman(surah) {
  const tertulis = (nomor) =>
    AppState.levelSelesai.includes(makeLevelKey(surah.id, nomor)) ||
    getAyahProgress(surah.id, nomor).status === 'hafal';
  const jumlah = surah.ayat.filter((a) => tertulis(a.nomor)).length;
  const penuh = jumlah === surah.ayat.length;

  dom.halamanJudul.textContent = dom.surahArabicName.textContent;
  dom.halaman.setAttribute('aria-label', `Halaman Surah ${surah.nama}`);
  dom.halamanBismillah.hidden = !surah.bismillah;
  dom.halamanBismillah.textContent = surah.bismillah || '';
  dom.halaman.classList.toggle('is-penuh', penuh);
  dom.halamanInfo.textContent = penuh
    ? `${surah.nama} selesai ditulis ✓ · Skor ${AppState.skor}`
    : `${surah.nama} · ${jumlah}/${surah.ayat.length} ayat · Skor ${AppState.skor}`;

  renderIsiHalaman(dom.halamanIsi, {
    surah,
    tertulis,
    indexAktif: AppState.activeAyahIndex,
    angka: toArabicNumeral,
    tulisTeks: (el, ayat) => renderArabicWithTajweed(el, ayat.arab, 0, ayat),
  });
  gulirKeAyatAktif(dom.halamanGulir);
}

function renderAyahCard() {
  const surah = getCurrentSurah();
  const ayah = getCurrentAyah();
  if (!surah || !ayah) return;

  const progress = getAyahProgress(surah.id, ayah.nomor);
  const isSusunMode = AppState.mode === 'susun';

  dom.ayahPosition.textContent = `Ayat ${ayah.nomor} dari ${surah.ayat.length}`;

  dom.ayahStatusText.classList.remove('is-hafal', 'is-ulang');
  if (progress.status === 'hafal') {
    dom.ayahStatusText.textContent = 'Sudah hafal';
    dom.ayahStatusText.classList.add('is-hafal');
  } else if (progress.status === 'ulang') {
    dom.ayahStatusText.textContent = 'Perlu diulang';
    dom.ayahStatusText.classList.add('is-ulang');
  } else {
    dom.ayahStatusText.textContent = 'Belum ditandai';
  }

  dom.repeatLabel.textContent = `Ulangi ×${progress.repeats}`;
  dom.btnRepeat.hidden = isSusunMode;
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
  });

  // Tampilkan panggung sesuai mode aktif
  dom.susunStage.hidden = !isSusunMode;
  dom.halaman.hidden = !isSusunMode;
  dom.workspace.dataset.mode = AppState.mode;
  dom.arabicStage.hidden = isSusunMode;
  dom.helperStrip.hidden = isSusunMode;

  renderBarSesi();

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
  dom.btnMarkUlang.setAttribute('aria-pressed', String(isUlang));
  dom.btnMarkHafal.classList.toggle('is-active', isHafal);
  dom.btnMarkHafal.setAttribute('aria-pressed', String(isHafal));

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
      if (window.matchMedia('(max-width: 960px)').matches) {
        setActiveView('latihan');
      }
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
    ? 'Sudah 7 hari sejak cadangan terakhir'
    : 'Progres hafalanmu belum dicadangkan';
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

// Satu-satunya tempat yang menentukan isi kartu; selalu dihitung dari state.
function renderKartuMurajaah() {
  if (!dom.kartuMurajaah || !AppState.dataset) return;
  const jumlah = sesi ? 0 : antreanHariIni(AppState.progress, AppState.dataset.surah).length;
  const jangkar = document.querySelector('.ayah-card');
  const sebelum = jangkar.getBoundingClientRect().top;

  dom.kartuMurajaah.hidden = Boolean(sesi) || (jumlah === 0 && !ringkasanSesi);
  dom.btnMulaiMurajaah.hidden = jumlah === 0;
  const menunggu =
    jumlah > BATAS_SESI
      ? `${jumlah} ayat menunggu · per sesi ${BATAS_SESI} ayat`
      : jumlah > 0
        ? `${jumlah} ayat menunggu diulang`
        : '';
  dom.kartuMurajaahJumlah.textContent = [ringkasanSesi, menunggu].filter(Boolean).join(' ');

  // Kartu muncul/hilang di atas ayat: geser balik agar tombol tidak pindah di bawah jari.
  const selisih = jangkar.getBoundingClientRect().top - sebelum;
  if (selisih && window.scrollY > 0) window.scrollBy({ top: selisih, behavior: 'instant' });
}

// Mengakhiri sesi (selesai, keluar, atau pindah) dan memulihkan mode latihan semula.
function akhiriSesi() {
  const { modeSemula } = sesi;
  sesi = null;
  AppState.isUjiRevealed = false;
  if (AppState.mode === 'uji') AppState.mode = modeSemula;
  if (AppState.mode === 'susun') prepareSusunForCurrentAyah();
  else if (AppState.mode === 'potongan') prepareClozeForCurrentAyah(false);
  persistState();
}

function renderBarSesi() {
  if (sesi) {
    const item = sesi.antrean[sesi.posisi];
    const pindah =
      AppState.mode !== 'uji' ||
      AppState.activeSurahId !== item.surahId ||
      AppState.activeAyahIndex !== item.index;
    // Pengguna berpindah sendiri: sesi berakhir, jawaban yang sudah ada tetap tersimpan.
    if (pindah) {
      akhiriSesi();
      queueMicrotask(renderAll);
    }
  }
  dom.barSesi.hidden = !sesi;
  document.body.classList.toggle('sedang-murajaah', Boolean(sesi));
  if (!sesi) return;
  dom.barSesiInfo.textContent = `Muraja'ah ${sesi.posisi + 1} dari ${sesi.antrean.length}`;
  dom.btnSesiLihat.hidden = AppState.isUjiRevealed;
  dom.btnSesiLupa.hidden = !AppState.isUjiRevealed;
  dom.btnSesiIngat.hidden = !AppState.isUjiRevealed;
}

function tampilkanItemSesi() {
  const item = sesi.antrean[sesi.posisi];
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
  const antrean = antreanHariIni(AppState.progress, AppState.dataset.surah).slice(0, BATAS_SESI);
  if (!antrean.length) return;
  SFX.playTap();
  ringkasanSesi = '';
  sesi = { antrean, posisi: 0, ingat: 0, modeSemula: AppState.mode, surahTuntas: null };
  tampilkanItemSesi();
}

function selesaikanSesi() {
  const { ingat, antrean, surahTuntas } = sesi;
  ringkasanSesi = `Selesai! ${ingat} dari ${antrean.length} ayat diingat.`;
  akhiriSesi();
  renderAll();
  window.scrollTo({ top: 0 });
  SFX.playCelebration();
  // Cek ulang: ayat lain di surah ini bisa saja dijawab "Lupa" setelahnya.
  if (surahTuntas && isSurahCompleted(surahTuntas)) openCelebrationModal(surahTuntas);
}

function jawabSesi(ingat) {
  if (!sesi) return;
  const surah = getCurrentSurah();
  const ayah = getCurrentAyah();
  const tuntasSebelumnya = isSurahCompleted(surah);
  // Sama seperti tombol "Sudah Hafal": ayat ikut dihitung sebagai level selesai.
  if (ingat) markLevelCompleted(surah.id, ayah.nomor);
  setAyahProgress(surah.id, ayah.nomor, { status: ingat ? 'hafal' : 'ulang' });
  if (ingat) {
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

function setActiveView(viewName) {
  AppState.activeView = viewName;
  dom.workspace.dataset.activeView = viewName;

  dom.navLinks.forEach((link) => {
    const active = link.dataset.view === viewName;
    link.classList.toggle('is-active', active);
    if (active) {
      link.setAttribute('aria-current', 'page');
    } else {
      link.removeAttribute('aria-current');
    }
  });
}

function renderAll() {
  applyPreferencesToDOM();
  renderBackupReminder();
  renderKartuMurajaah();
  renderSurahProgress();
  renderAyahCard();
  renderAyahGrid();
  renderResetControls();
}

/* ============================================================================
   7. Handler Interaksi Pengguna
   ============================================================================ */

function goToAyah(newIndex) {
  const surah = getCurrentSurah();
  if (!surah) return;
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

function selectSurah(surahId) {
  if (!AppState.dataset?.byId?.has(surahId)) return;

  AppState.activeSurahId = surahId;
  AppState.activeAyahIndex = 0;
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

    AppState.activeSurahId = restored.activeSurahId;
    AppState.activeAyahIndex = restored.activeAyahIndex;
    AppState.ayatTerakhir = restored.ayatTerakhir;
    AppState.mode = restored.mode;
    AppState.showTranslation = restored.showTranslation;
    AppState.arabicSize = restored.arabicSize;
    AppState.arabicFont = restored.arabicFont;
    AppState.tajwidColors = restored.tajwidColors;
    AppState.theme = restored.theme;
    AppState.soundMuted = restored.soundMuted;
    AppState.surahSort = restored.surahSort || 'ramah-anak';
    AppState.skor = restored.skor;
    AppState.levelSelesai = restored.levelSelesai;
    AppState.progress = restored.progress;
    ringkasanSesi = '';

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

  // Tombol Pilih Surat di pojok kiri atas header
  dom.btnOpenSurahPicker?.addEventListener('click', () => {
    SFX.playTap();
    openSurahModal();
  });

  dom.btnCloseSurahModal?.addEventListener('click', () => {
    SFX.playTap();
    closeSurahModal();
  });

  dom.surahModal?.addEventListener('click', (event) => {
    if (event.target === dom.surahModal) {
      closeSurahModal();
    }
  });

  // Tab pengurutan daftar surah (Sesuai Mushaf vs Paling Pendek / Ramah Anak)
  dom.surahSortButtons.forEach((btn) => {
    btn.addEventListener('click', () => {
      const nextSort = btn.dataset.sort;
      if (nextSort !== 'mushaf' && nextSort !== 'ramah-anak') return;
      SFX.playTap();
      AppState.surahSort = nextSort;
      persistState();
      renderSurahSelector();
      renderSurahModalList();
    });
  });

  // Modal Selebrasi Selesai Surah
  dom.btnCelebrationNext?.addEventListener('click', () => {
    SFX.playTap();
    const surah = getCurrentSurah();
    const nextSurah = surah ? getNextPlayableSurah(surah.id) : null;
    closeCelebrationModal();
    if (nextSurah) {
      selectSurah(nextSurah.id);
    }
  });

  dom.btnCelebrationRepeat?.addEventListener('click', () => {
    SFX.playTap();
    closeCelebrationModal();
    AppState.activeAyahIndex = 0;
    AppState.mode = 'susun';
    prepareSusunForCurrentAyah();
    persistState();
    renderAll();
  });

  dom.btnCelebrationClose?.addEventListener('click', () => {
    SFX.playTap();
    closeCelebrationModal();
  });

  dom.celebrationModal?.addEventListener('click', (event) => {
    if (event.target === dom.celebrationModal) {
      closeCelebrationModal();
    }
  });

  // Tombol Mute / Unmute SFX di pojok kanan atas
  dom.btnMuteToggle?.addEventListener('click', toggleMute);

  // Navigasi tampilan (Latihan / Daftar Ayat)
  dom.navLinks.forEach((link) => {
    link.addEventListener('click', () => {
      SFX.playTap();
      const targetView = link.dataset.view;
      setActiveView(targetView);
      if (targetView === 'daftar' && !window.matchMedia('(max-width: 960px)').matches) {
        document.getElementById('side-panel')?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      }
    });
  });

  // Pemilih mode latihan
  dom.modeButtons.forEach((btn) => {
    btn.addEventListener('click', () => {
      SFX.playTap();
      setPracticeMode(btn.dataset.mode);
    });
  });

  // Kontrol gameplay Susun Ayat
  dom.btnRestartLevel.addEventListener('click', () => {
    SFX.playTap();
    prepareSusunForCurrentAyah();
    renderAyahCard();
  });

  dom.btnGameRetry.addEventListener('click', () => {
    SFX.playTap();
    prepareSusunForCurrentAyah();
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

  // Pilih surah dari panel samping
  dom.surahSelect.addEventListener('change', (event) => {
    SFX.playTap();
    selectSurah(event.target.value);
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
  dom.btnThemeHeader.addEventListener('click', toggleTheme);
  dom.btnThemePanel.addEventListener('click', toggleTheme);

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
      if (AppState.levelSelesai.length === 0) {
        AppState.skor = 0;
      }
      if (AppState.mode === 'susun') {
        prepareSusunForCurrentAyah();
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
    dom.btnHalaman.textContent = terbuka ? 'Ringkas' : 'Lihat penuh';
    dom.btnHalaman.setAttribute('aria-expanded', String(terbuka));
    gulirKeAyatAktif(dom.halamanGulir);
  });

  dom.btnMulaiMurajaah.addEventListener('click', mulaiSesi);
  dom.btnSesiLihat.addEventListener('click', () => {
    SFX.playTap();
    AppState.isUjiRevealed = true;
    renderChunksAndHint(getCurrentAyah());
  });
  // Keluar: jawaban yang sudah diberikan tetap tersimpan, mode semula dipulihkan.
  dom.btnSesiKeluar.addEventListener('click', () => {
    SFX.playTap();
    akhiriSesi();
    renderAll();
  });
  dom.btnSesiLupa.addEventListener('click', () => jawabSesi(false));
  dom.btnSesiIngat.addEventListener('click', () => jawabSesi(true));

  dom.btnExportProgress.addEventListener('click', handleExportProgress);
  dom.btnBackupReminderExport.addEventListener('click', handleExportProgress);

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
    if (event.key === 'Escape') {
      if (dom.surahModal && !dom.surahModal.hidden) {
        closeSurahModal();
        return;
      }
      if (dom.celebrationModal && !dom.celebrationModal.hidden) {
        closeCelebrationModal();
        return;
      }
    }

    // Selama sesi muraja'ah, pintasan papan ketik dimatikan agar tidak mengubah status/ayat.
    if (sesi) return;

    if (
      event.target instanceof HTMLSelectElement ||
      event.target instanceof HTMLInputElement ||
      event.target instanceof HTMLTextAreaElement ||
      !dom.iosInstallModal.hidden ||
      (dom.surahModal && !dom.surahModal.hidden) ||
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
   8. Kontroler PWA (Service Worker, Install Prompt, iOS Guide, Status Luring)
   ============================================================================ */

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

  if (document.readyState === 'complete') {
    setupServiceWorker();
  } else {
    window.addEventListener('load', setupServiceWorker, { once: true });
  }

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

  function syncInstallButton() {
    if (isStandalone) {
      dom.btnInstallPwa.hidden = true;
      dom.btnThemeHeader.hidden = false;
      return;
    }

    if (deferredPrompt || isIOS) {
      dom.btnInstallPwa.hidden = false;
      dom.btnThemeHeader.hidden = true;
    } else {
      dom.btnInstallPwa.hidden = true;
      dom.btnThemeHeader.hidden = false;
    }
  }

  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault();
    deferredPrompt = event;
    syncInstallButton();
  });

  window.addEventListener('appinstalled', () => {
    deferredPrompt = null;
    dom.btnInstallPwa.hidden = true;
    dom.btnThemeHeader.hidden = false;
  });

  dom.btnInstallPwa.addEventListener('click', async () => {
    if (deferredPrompt) {
      await deferredPrompt.prompt();
      const { outcome } = await deferredPrompt.userChoice;
      if (outcome === 'accepted') {
        deferredPrompt = null;
        dom.btnInstallPwa.hidden = true;
        dom.btnThemeHeader.hidden = false;
      }
      return;
    }

    if (isIOS) {
      dom.iosInstallModal.hidden = false;
      dom.btnCloseIosModal.focus();
    }
  });

  dom.btnCloseIosModal.addEventListener('click', () => {
    dom.iosInstallModal.hidden = true;
  });

  dom.iosInstallModal.addEventListener('click', (event) => {
    if (event.target === dom.iosInstallModal) {
      dom.iosInstallModal.hidden = true;
    }
  });

  window.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && !dom.iosInstallModal.hidden) {
      dom.iosInstallModal.hidden = true;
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
    const dataset = await DatasetLoader.loadAll({ forceRefresh });
    AppState.dataset = dataset;

    const hasActiveSurah = dataset.byId.has(AppState.activeSurahId);
    if (!hasActiveSurah) {
      AppState.activeSurahId = dataset.surah[0].id;
      AppState.activeAyahIndex = 0;
    }

    if (AppState.mode === 'susun') {
      prepareSusunForCurrentAyah();
    } else if (AppState.mode === 'potongan') {
      prepareClozeForCurrentAyah(false);
    }

    persistState();
    renderSurahSelector();
    setActiveView('latihan');
    renderAll();
    renderBackupReminder({ allowShow: true });
    renderKartuMurajaah();

    dom.statusScreen.hidden = true;
    dom.workspace.hidden = false;
    // Posisi baru bisa dihitung setelah area latihan tampil dan font Arab termuat.
    gulirKeAyatAktif(dom.halamanGulir);
    document.fonts?.ready.then(() => gulirKeAyatAktif(dom.halamanGulir));
  } catch (error) {
    dom.statusMessage.textContent =
      error instanceof Error
        ? error.message
        : 'Terjadi kesalahan saat memuat dataset Juz 30.';
    dom.btnRetryLoad.hidden = false;
  }
}

applyPreferencesToDOM();
renderTajwidLegend();
bindEvents();
initPWA();
initializeDataset();
