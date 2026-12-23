/**
 * murajaah.js — Jadwal ulang berjarak (spaced repetition) sederhana.
 * Fungsi murni tanpa DOM. Ayat "hafal" diulang lagi setelah 1, 3, 7, 14, 30 hari;
 * ayat "ulang" (lupa) langsung masuk antrean.
 */

export const INTERVAL_HARI = [1, 3, 7, 14, 30];
export const BATAS_SESI = 10;
const DAY_MS = 24 * 60 * 60 * 1000;

/** Tanggal lokal 'YYYY-MM-DD' (hari berganti mengikuti jam pengguna). */
export function hariIni(now = new Date()) {
  const dua = (n) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${dua(now.getMonth() + 1)}-${dua(now.getDate())}`;
}

/** Berapa hari sebuah ayat sudah lewat jatuh tempo; null bila belum waktunya. */
export function hariTerlambat(entry, today = hariIni()) {
  if (!entry) return null;
  if (entry.status === 'ulang') return 0;
  if (entry.status !== 'hafal') return null;
  const lalu = Math.round((Date.parse(today) - Date.parse(entry.terakhir || '')) / DAY_MS);
  // Tanpa tanggal (data lama) atau tanggal di masa depan (jam salah): ulangi sekarang.
  if (!Number.isFinite(lalu) || lalu < 0) return 0;
  const sisa = lalu - INTERVAL_HARI[entry.tingkat || 0];
  return sisa >= 0 ? sisa : null;
}

/** Entri baru setelah ayat diulang: ingat menaikkan tingkat, lupa mengulang dari awal. */
export function jadwalkan(entry, ingat, today = hariIni()) {
  if (!ingat) return { status: 'ulang', tingkat: 0, terakhir: today };
  let tingkat = 0;
  if (entry?.status === 'hafal') {
    tingkat = entry.tingkat || 0;
    // Naik hanya bila memang sudah waktunya, bukan karena ditandai berkali-kali.
    if (hariTerlambat(entry, today) !== null && entry.terakhir) {
      tingkat = Math.min(tingkat + 1, INTERVAL_HARI.length - 1);
    }
  }
  return { status: 'hafal', tingkat, terakhir: today };
}

/** Antrean ayat jatuh tempo: yang lupa ('ulang') lebih dulu, lalu yang paling terlambat. */
export function antreanHariIni(progress, surahList, today = hariIni()) {
  const antrean = [];
  for (const surah of surahList || []) {
    surah.ayat.forEach((ayat, index) => {
      const entry = progress?.[surah.id]?.[String(ayat.nomor)];
      const terlambat = hariTerlambat(entry, today);
      if (terlambat !== null) {
        antrean.push({ surahId: surah.id, index, terlambat, lupa: entry.status === 'ulang' });
      }
    });
  }
  return antrean.sort((a, b) => b.lupa - a.lupa || b.terlambat - a.terlambat);
}
