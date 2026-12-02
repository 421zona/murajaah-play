/**
 * Hafalan Juz 30 — Aplikasi PWA Statis (Vanilla JS Murni)
 * Arsitektur sederhana:
 * 1. DatasetLoader  : Memuat dan memvalidasi dataset JSON surah Juz 30.
 * 2. StorageManager : Menyimpan progres hafalan & preferensi di localStorage.
 * 3. AppState       : State tunggal aplikasi yang mudah diprediksi.
 * 4. Renderer       : Memperbarui DOM sesuai state tanpa framework eksternal.
 * 5. PWAController  : Registrasi Service Worker, prompt pemasangan, & status luring.
 */

const DATASET_URL = './data/juz30-sample.json';
const STORAGE_KEY = 'hafalan_juz30_state_v1';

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

/* ============================================================================
   2. Modul Loader Dataset JSON
   ============================================================================ */

const DatasetLoader = (() => {
  const memoryCache = new Map();

  /**
   * Memvalidasi struktur dasar dataset JSON agar aman dirender.
   * @param {unknown} payload
   */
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

  /**
   * Memuat dataset JSON dari URL relatif (siap untuk GitHub Pages & offline SW).
   * @param {string} url
   * @param {{ forceRefresh?: boolean }} options
   */
  async function load(url = DATASET_URL, options = {}) {
    if (!options.forceRefresh && memoryCache.has(url)) {
      return memoryCache.get(url);
    }

    const response = await fetch(url, {
      headers: { Accept: 'application/json' },
    });

    if (!response.ok) {
      throw new Error(`Gagal memuat dataset (HTTP ${response.status}).`);
    }

    const json = await response.json();
    const validated = validateDataset(json);
    memoryCache.set(url, validated);
    return validated;
  }

  return { load };
})();

/* ============================================================================
   3. Penyimpanan Lokal (localStorage)
   ============================================================================ */

const StorageManager = (() => {
  const DEFAULT_PERSISTED = {
    activeSurahId: 'an-naba',
    activeAyahIndex: 0,
    mode: 'baca', // 'baca' | 'potongan' | 'uji'
    showTranslation: true,
    arabicSize: 'md', // 'sm' | 'md' | 'lg'
    theme: 'light', // 'light' | 'dark'
    progress: {}, // { [surahId]: { [ayahNomor]: { status: 'belum'|'ulang'|'hafal', repeats: number } } }
  };

  function read() {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (!raw) return structuredClone(DEFAULT_PERSISTED);
      const parsed = JSON.parse(raw);
      return {
        ...structuredClone(DEFAULT_PERSISTED),
        ...parsed,
        progress: parsed?.progress && typeof parsed.progress === 'object' ? parsed.progress : {},
      };
    } catch {
      return structuredClone(DEFAULT_PERSISTED);
    }
  }

  function write(state) {
    try {
      const snapshot = {
        activeSurahId: state.activeSurahId,
        activeAyahIndex: state.activeAyahIndex,
        mode: state.mode,
        showTranslation: state.showTranslation,
        arabicSize: state.arabicSize,
        theme: state.theme,
        progress: state.progress,
      };
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(snapshot));
    } catch {
      // Abaikan jika penyimpanan penuh atau mode privat membatasi localStorage
    }
  }

  return { read, write };
})();

/* ============================================================================
   4. Inisialisasi State Aplikasi
   ============================================================================ */

const saved = StorageManager.read();

const AppState = {
  dataset: null,
  activeSurahId: saved.activeSurahId,
  activeAyahIndex: saved.activeAyahIndex,
  mode: saved.mode,
  filter: 'semua', // 'semua' | 'belum' | 'ulang' | 'hafal'
  activeView: 'latihan', // 'latihan' | 'daftar' (untuk layar kecil/tablet potret)
  showTranslation: saved.showTranslation,
  arabicSize: saved.arabicSize,
  theme: saved.theme,
  progress: saved.progress,

  // State interaksi sementara per ayat
  selectedChunkIndex: null,
  concealedChunkIndices: new Set(),
  revealedClozeIndices: new Set(),
  isUjiRevealed: false,
  confirmingReset: false,
};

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
  };
  StorageManager.write(AppState);
}

/**
 * Menyiapkan potongan ayat yang disembunyikan saat memasuki mode 'potongan'.
 */
function prepareClozeForCurrentAyah(randomize = false) {
  const ayah = getCurrentAyah();
  AppState.concealedChunkIndices = new Set();
  AppState.revealedClozeIndices = new Set();
  AppState.selectedChunkIndex = null;

  if (!ayah || !ayah.potongan.length) return;

  const total = ayah.potongan.length;
  if (randomize) {
    const targetCount = Math.max(1, Math.ceil(total / 2));
    const indices = Array.from({ length: total }, (_, idx) => idx);
    for (let i = indices.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [indices[i], indices[j]] = [indices[j], indices[i]];
    }
    indices.slice(0, targetCount).forEach((idx) => AppState.concealedChunkIndices.add(idx));
  } else {
    // Pola deterministik: sembunyikan potongan indeks ganjil (atau terakhir jika hanya 2)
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

  navLinks: document.querySelectorAll('.nav-link'),
  btnInstallPwa: document.getElementById('btn-install-pwa'),
  btnThemeHeader: document.getElementById('btn-theme-header'),
  themeHeaderLabel: document.getElementById('theme-header-label'),

  surahTitle: document.getElementById('surah-title'),
  surahMeta: document.getElementById('surah-meta'),
  surahArabicName: document.getElementById('surah-arabic-name'),
  progressSummary: document.getElementById('progress-summary'),
  progressBar: document.getElementById('progress-bar'),
  progressFill: document.getElementById('progress-fill'),

  modeButtons: document.querySelectorAll('.mode-btn'),
  ayahPosition: document.getElementById('ayah-position'),
  ayahStatusText: document.getElementById('ayah-status-text'),
  btnRepeat: document.getElementById('btn-repeat'),
  repeatLabel: document.getElementById('repeat-label'),
  bismillahLine: document.getElementById('bismillah-line'),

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

  btnMarkUlang: document.getElementById('btn-mark-ulang'),
  btnMarkHafal: document.getElementById('btn-mark-hafal'),
  btnPrevAyah: document.getElementById('btn-prev-ayah'),
  btnNextAyah: document.getElementById('btn-next-ayah'),

  surahSelect: document.getElementById('surah-select'),
  filterButtons: document.querySelectorAll('.filter-btn'),
  ayahGrid: document.getElementById('ayah-grid'),
  ayahGridEmpty: document.getElementById('ayah-grid-empty'),

  sizeButtons: document.querySelectorAll('.size-btn'),
  btnThemePanel: document.getElementById('btn-theme-panel'),
  btnResetProgress: document.getElementById('btn-reset-progress'),
  btnResetConfirm: document.getElementById('btn-reset-confirm'),
  btnResetCancel: document.getElementById('btn-reset-cancel'),

  offlineBanner: document.getElementById('offline-banner'),
  iosInstallModal: document.getElementById('ios-install-modal'),
  btnCloseIosModal: document.getElementById('btn-close-ios-modal'),
};

/* ============================================================================
   6. Fungsi Render UI
   ============================================================================ */

function applyPreferencesToDOM() {
  dom.html.dataset.theme = AppState.theme;
  dom.html.dataset.arabicSize = AppState.arabicSize;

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
}

function renderSurahSelector() {
  const surahs = AppState.dataset?.surah || [];
  dom.surahSelect.innerHTML = '';

  surahs.forEach((surah) => {
    const option = document.createElement('option');
    option.value = surah.id;
    option.textContent = `${surah.nomor}. Surah ${surah.nama} (${surah.jumlahAyat} ayat)`;
    option.selected = surah.id === AppState.activeSurahId;
    dom.surahSelect.appendChild(option);
  });
}

function renderSurahProgress() {
  const surah = getCurrentSurah();
  if (!surah) return;

  dom.surahTitle.textContent = `Surah ${surah.nama}`;
  dom.surahMeta.textContent = `Surah ke-${surah.nomor} · ${surah.golongan} · ${surah.jumlahAyat} Ayat · ${surah.artiNama}`;
  dom.surahArabicName.textContent = `سُورَةُ ${surah.namaArab}`;

  let hafalCount = 0;
  for (const ayat of surah.ayat) {
    if (getAyahProgress(surah.id, ayat.nomor).status === 'hafal') {
      hafalCount += 1;
    }
  }

  const total = surah.ayat.length;
  const pct = total > 0 ? Math.round((hafalCount / total) * 100) : 0;

  dom.progressSummary.textContent = `${hafalCount} / ${total} ayat hafal (${pct}%)`;
  dom.progressBar.setAttribute('aria-valuemax', String(total));
  dom.progressBar.setAttribute('aria-valuenow', String(hafalCount));
  dom.progressFill.style.width = `${pct}%`;
}

function renderChunksAndHint(ayah) {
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
    btn.textContent = item.arab;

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

  // Ornamen nomor akhir ayat
  const endMark = document.createElement('span');
  endMark.className = 'ayah-end-mark';
  endMark.setAttribute('aria-label', `Akhir ayat ${ayah.nomor}`);
  endMark.textContent = `﴿${toArabicNumeral(ayah.nomor)}﴾`;
  dom.chunksContainer.appendChild(endMark);

  // Perbarui teks bantuan arti potongan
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
    arabSpan.textContent = selected.arab;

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

function renderAyahCard() {
  const surah = getCurrentSurah();
  const ayah = getCurrentAyah();
  if (!surah || !ayah) return;

  const progress = getAyahProgress(surah.id, ayah.nomor);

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

  // Tampilkan basmalah pada ayat pertama
  const showBismillah = ayah.nomor === 1 && Boolean(surah.bismillah);
  dom.bismillahLine.hidden = !showBismillah;
  if (showBismillah) {
    dom.bismillahLine.textContent = surah.bismillah;
  }

  // Segmen mode aktif
  dom.modeButtons.forEach((btn) => {
    const active = btn.dataset.mode === AppState.mode;
    btn.classList.toggle('is-active', active);
    btn.setAttribute('aria-selected', String(active));
  });

  renderChunksAndHint(ayah);

  // Terjemahan
  dom.ayahTranslation.textContent = ayah.terjemahan;
  dom.ayahTranslation.hidden = !AppState.showTranslation;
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

  if (AppState.mode === 'potongan') {
    prepareClozeForCurrentAyah(false);
  }

  StorageManager.write(AppState);
  renderAyahCard();
  renderAyahGrid();
}

function setPracticeMode(newMode) {
  AppState.mode = newMode;
  AppState.selectedChunkIndex = null;
  AppState.isUjiRevealed = false;

  if (newMode === 'potongan') {
    prepareClozeForCurrentAyah(false);
  }

  StorageManager.write(AppState);
  renderAyahCard();
}

function handleChunkTap(index) {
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

function toggleAyahStatus(targetStatus) {
  const surah = getCurrentSurah();
  const ayah = getCurrentAyah();
  if (!surah || !ayah) return;

  const current = getAyahProgress(surah.id, ayah.nomor);
  const nextStatus = current.status === targetStatus ? 'belum' : targetStatus;
  setAyahProgress(surah.id, ayah.nomor, { status: nextStatus });

  renderSurahProgress();
  renderAyahCard();
  renderAyahGrid();
}

function incrementRepeat() {
  const surah = getCurrentSurah();
  const ayah = getCurrentAyah();
  if (!surah || !ayah) return;

  const current = getAyahProgress(surah.id, ayah.nomor);
  setAyahProgress(surah.id, ayah.nomor, { repeats: current.repeats + 1 });
  renderAyahCard();
}

function toggleTheme() {
  AppState.theme = AppState.theme === 'dark' ? 'light' : 'dark';
  StorageManager.write(AppState);
  applyPreferencesToDOM();
}

function bindEvents() {
  // Navigasi tampilan (Latihan / Daftar Ayat)
  dom.navLinks.forEach((link) => {
    link.addEventListener('click', () => {
      const targetView = link.dataset.view;
      setActiveView(targetView);
      if (targetView === 'daftar' && !window.matchMedia('(max-width: 960px)').matches) {
        document.getElementById('side-panel')?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      }
    });
  });

  // Pemilih mode latihan
  dom.modeButtons.forEach((btn) => {
    btn.addEventListener('click', () => setPracticeMode(btn.dataset.mode));
  });

  // Tombol ulangi bacaan
  dom.btnRepeat.addEventListener('click', incrementRepeat);

  // Mode Uji Ayat: buka teks ayat
  dom.btnRevealAyah.addEventListener('click', () => {
    AppState.isUjiRevealed = true;
    const ayah = getCurrentAyah();
    if (ayah) renderChunksAndHint(ayah);
  });

  // Kontrol Mode Potongan
  dom.btnShuffleCloze.addEventListener('click', () => {
    prepareClozeForCurrentAyah(true);
    const ayah = getCurrentAyah();
    if (ayah) renderChunksAndHint(ayah);
  });

  dom.btnRevealAllChunks.addEventListener('click', () => {
    AppState.concealedChunkIndices.forEach((idx) =>
      AppState.revealedClozeIndices.add(idx)
    );
    const ayah = getCurrentAyah();
    if (ayah) renderChunksAndHint(ayah);
  });

  // Toggle terjemahan
  dom.btnToggleTranslation.addEventListener('click', () => {
    AppState.showTranslation = !AppState.showTranslation;
    StorageManager.write(AppState);
    renderAyahCard();
  });

  // Penilaian mandiri
  dom.btnMarkUlang.addEventListener('click', () => toggleAyahStatus('ulang'));
  dom.btnMarkHafal.addEventListener('click', () => toggleAyahStatus('hafal'));

  // Navigasi ayat
  dom.btnPrevAyah.addEventListener('click', () =>
    goToAyah(AppState.activeAyahIndex - 1)
  );
  dom.btnNextAyah.addEventListener('click', () =>
    goToAyah(AppState.activeAyahIndex + 1)
  );

  // Pilih surah
  dom.surahSelect.addEventListener('change', (event) => {
    AppState.activeSurahId = event.target.value;
    AppState.activeAyahIndex = 0;
    AppState.selectedChunkIndex = null;
    AppState.isUjiRevealed = false;
    if (AppState.mode === 'potongan') {
      prepareClozeForCurrentAyah(false);
    }
    StorageManager.write(AppState);
    renderAll();
  });

  // Filter daftar ayat
  dom.filterButtons.forEach((btn) => {
    btn.addEventListener('click', () => {
      AppState.filter = btn.dataset.filter;
      renderAyahGrid();
    });
  });

  // Ukuran huruf Arab
  dom.sizeButtons.forEach((btn) => {
    btn.addEventListener('click', () => {
      AppState.arabicSize = btn.dataset.size;
      StorageManager.write(AppState);
      applyPreferencesToDOM();
    });
  });

  // Tema terang / gelap
  dom.btnThemeHeader.addEventListener('click', toggleTheme);
  dom.btnThemePanel.addEventListener('click', toggleTheme);

  // Reset progres (dua langkah aman tanpa window.confirm)
  dom.btnResetProgress.addEventListener('click', () => {
    AppState.confirmingReset = true;
    renderResetControls();
  });

  dom.btnResetCancel.addEventListener('click', () => {
    AppState.confirmingReset = false;
    renderResetControls();
  });

  dom.btnResetConfirm.addEventListener('click', () => {
    const surah = getCurrentSurah();
    if (surah) {
      delete AppState.progress[surah.id];
      StorageManager.write(AppState);
    }
    AppState.confirmingReset = false;
    renderAll();
  });

  // Muat ulang jika terjadi galat jaringan
  dom.btnRetryLoad.addEventListener('click', () => initializeDataset(true));

  // Pintasan papan ketik untuk desktop & iPad dengan keyboard
  window.addEventListener('keydown', (event) => {
    if (
      event.target instanceof HTMLSelectElement ||
      event.target instanceof HTMLInputElement ||
      event.target instanceof HTMLTextAreaElement ||
      !dom.iosInstallModal.hidden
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
    } else if (event.key.toLowerCase() === 'r') {
      incrementRepeat();
    }
  });
}

/* ============================================================================
   8. Kontroler PWA (Service Worker, Install Prompt, iOS Guide, Status Luring)
   ============================================================================ */

function initPWA() {
  // 1. Registrasi Service Worker
  if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('./sw.js').catch(() => {
        // Service worker bersifat progressive enhancement; aplikasi tetap berjalan
      });
    });
  }

  // 2. Indikator koneksi luring
  function syncOnlineStatus() {
    dom.offlineBanner.hidden = navigator.onLine;
  }
  syncOnlineStatus();
  window.addEventListener('online', syncOnlineStatus);
  window.addEventListener('offline', syncOnlineStatus);

  // 3. Deteksi mode standalone (sudah terpasang) & perangkat iOS/iPadOS
  const isStandalone =
    window.matchMedia('(display-mode: standalone)').matches ||
    window.navigator.standalone === true;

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
  dom.statusMessage.textContent = "Memuat dataset Surah An-Naba'...";

  try {
    const dataset = await DatasetLoader.load(DATASET_URL, { forceRefresh });
    AppState.dataset = dataset;

    const hasActiveSurah = dataset.surah.some(
      (s) => s.id === AppState.activeSurahId
    );
    if (!hasActiveSurah) {
      AppState.activeSurahId = dataset.surah[0].id;
      AppState.activeAyahIndex = 0;
    }

    if (AppState.mode === 'potongan') {
      prepareClozeForCurrentAyah(false);
    }

    renderSurahSelector();
    setActiveView('latihan');
    renderAll();

    dom.statusScreen.hidden = true;
    dom.workspace.hidden = false;
  } catch (error) {
    dom.statusMessage.textContent =
      error instanceof Error
        ? error.message
        : 'Terjadi kesalahan saat memuat dataset Juz 30.';
    dom.btnRetryLoad.hidden = false;
  }
}

applyPreferencesToDOM();
bindEvents();
initPWA();
initializeDataset();
