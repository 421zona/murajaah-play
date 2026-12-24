/**
 * audio.js — Alamat, ukuran, dan bantuan tampilan untuk audio qari.
 * Berkas audio tidak ikut dipasang; Juz 30 diunduh sekali sebagai paket,
 * surah 1–77 diunduh per surah. Berkas disimpan di Cache API terpisah.
 */

export const AUDIO_CACHE = 'hafalan-juz30-audio-v1';
export const AUDIO_QARI = {
  nama: 'Mishary Rashid Alafasy',
  bitrate: '128 kbps',
  sumber: 'EveryAyah.com',
  dasarUrl: 'https://everyayah.com/data/Alafasy_128kbps/',
};
export const AUDIO_MARKER_PAKET = './audio/qari/status/paket-juz30.json';
export const AUDIO_MARKER_PREFIX = './audio/qari/status/surah-';

export function kodeAudio(nomor) {
  return String(nomor).padStart(3, '0');
}

/** Alamat audio same-origin yang dilayani service worker. */
export function urlAudio(surahNomor, ayahNomor) {
  return `audio/qari/${kodeAudio(surahNomor)}/${kodeAudio(ayahNomor)}.mp3`;
}

/** Alamat sumber di EveryAyah.com. */
export function urlAudioRemote(surahNomor, ayahNomor) {
  return `${AUDIO_QARI.dasarUrl}${kodeAudio(surahNomor)}${kodeAudio(ayahNomor)}.mp3`;
}

export function urlPenandaSurah(surahId) {
  return `${AUDIO_MARKER_PREFIX}${surahId}.json`;
}

export function formatMB(bytes) {
  const mb = bytes / (1024 * 1024);
  const teks = mb.toLocaleString('id-ID', {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  });
  return `${teks} MB`;
}

/** Perkiraan durasi unduh; memakai downlink browser bila tersedia. */
export function perkiraanDetik(bytes, downlinkMbps = 2) {
  const mbps = Number.isFinite(downlinkMbps) && downlinkMbps > 0 ? downlinkMbps : 2;
  return Math.max(5, Math.ceil((bytes * 8) / (mbps * 1_000_000)));
}

export function formatDurasi(detik) {
  if (!Number.isFinite(detik) || detik <= 0) return '±1 menit';
  if (detik < 60) return `±${Math.max(1, Math.ceil(detik))} detik`;
  return `±${Math.max(1, Math.ceil(detik / 60))} menit`;
}
