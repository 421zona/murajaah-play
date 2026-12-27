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

const POLA_TANGGAL = /^\d{4}-\d{2}-\d{2}$/;

/** Benar hanya untuk tanggal 'YYYY-MM-DD' yang memang ada di kalender. */
export function tanggalSah(nilai) {
  if (typeof nilai !== 'string' || !POLA_TANGGAL.test(nilai)) return false;
  const [tahun, bulan, hari] = nilai.split('-').map(Number);
  const tanggal = new Date(tahun, bulan - 1, hari);
  return (
    tanggal.getFullYear() === tahun &&
    tanggal.getMonth() === bulan - 1 &&
    tanggal.getDate() === hari
  );
}

/** Daftar hari latihan: tanggal sah, unik, urut naik, simpan `batas` terakhir. */
export function rapikanHariLatihan(nilai, batas = 60) {
  const unik = new Set();
  if (Array.isArray(nilai)) {
    for (const item of nilai) {
      if (tanggalSah(item)) unik.add(item);
    }
  }
  const urut = Array.from(unik).sort();
  return batas > 0 ? urut.slice(-batas) : urut;
}

/** Catat satu hari latihan; hasilnya selalu rapi dan terbatas. */
export function tambahHariLatihan(hariLatihan, tanggal = hariIni(), batas = 60) {
  const unik = new Set(rapikanHariLatihan(hariLatihan, batas));
  if (tanggalSah(tanggal)) unik.add(tanggal);
  return Array.from(unik).sort().slice(-batas);
}

/**
 * Jumlah hari berturut-turut yang berakhir hari ini.
 * 0 bila hari ini belum ada latihan (tidak ada kalimat yang menyalahkan anak).
 */
export function hariBeruntun(hariLatihan, today = hariIni()) {
  if (!tanggalSah(today)) return 0;
  const sudah = new Set(rapikanHariLatihan(hariLatihan, 400));
  const [tahun, bulan, hari] = today.split('-').map(Number);
  let jumlah = 0;
  let tanggal = new Date(tahun, bulan - 1, hari);
  while (sudah.has(hariIni(tanggal))) {
    jumlah += 1;
    tanggal = new Date(tanggal.getFullYear(), tanggal.getMonth(), tanggal.getDate() - 1);
  }
  return jumlah;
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

/** Nama hari singkat, dimulai dari Minggu. */
export const NAMA_HARI = ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'];

/**
 * Tujuh hari terakhir (terlama lebih dulu, hari ini paling kanan).
 * `terisi` benar bila ada ayat yang ditandai hafal/ulang pada tanggal itu.
 * `hariLatihan` (daftar tanggal latihan) ikut dihitung, dan tanggal `terakhir`
 * dari progress semua surah tetap digabungkan.
 */
export function mingguan(progress, now = new Date(), jumlahHari = 7, hariLatihan = []) {
  const sudah = new Set(rapikanHariLatihan(hariLatihan, 400));
  for (const peta of Object.values(progress || {})) {
    if (!peta || typeof peta !== 'object') continue;
    for (const entri of Object.values(peta)) {
      if (entri && typeof entri.terakhir === 'string') sudah.add(entri.terakhir);
    }
  }
  const hasil = [];
  for (let i = jumlahHari - 1; i >= 0; i -= 1) {
    const tanggal = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i);
    const kunci = hariIni(tanggal);
    hasil.push({
      tanggal: kunci,
      nama: NAMA_HARI[tanggal.getDay()],
      terisi: sudah.has(kunci),
      iniHari: i === 0,
    });
  }
  return hasil;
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

/** Catat satu kesalahan Susun pada tanggal tertentu (menambah hitungan hari itu). */
export function catatSalahSusun(map = {}, levelKey, today = hariIni()) {
  const lama = map && map[levelKey];
  const sebelumnya =
    lama && lama.tanggal === today ? Math.max(0, Number(lama.jumlah) || 0) : 0;
  return { ...map, [levelKey]: { tanggal: today, jumlah: sebelumnya + 1 } };
}

/** Jumlah kesalahan Susun hari ini untuk kunci level; 0 bila tidak ada atau beda hari. */
export function salahSusunHariIni(map, levelKey, today = hariIni()) {
  const item = map && map[levelKey];
  if (!item || item.tanggal !== today) return 0;
  return Math.max(0, Math.floor(Number(item.jumlah) || 0));
}

/** Hapus catatan kesalahan Susun sebuah ayat (setelah dijawab "Ingat" di sesi ulang). */
export function hapusSalahSusun(map = {}, levelKey) {
  const salinan = { ...(map || {}) };
  delete salinan[levelKey];
  return salinan;
}

/**
 * Status ayat setelah permainan Susun selesai.
 * Tanpa kesalahan -> hafal. Dengan satu kesalahan atau lebih -> perlu diulang,
 * kecuali ayat sudah hafal sebelumnya (status hafal tidak boleh turun).
 */
export function statusSetelahSusun({ kesalahan = 0, statusLama = null } = {}) {
  const jumlah = Math.max(0, Number(kesalahan) || 0);
  if (jumlah === 0) {
    return { status: 'hafal', pesan: 'Selesai disusun, besok kita uji' };
  }
  if (statusLama === 'hafal') {
    return { status: 'hafal', pesan: `Selesai disusun dengan ${jumlah} kesalahan — tetap hafal.` };
  }
  return { status: 'ulang', pesan: `Ayat ini sudah tercatat. Ada ${jumlah} kesalahan, jadi nanti kita ulang lagi.` };
}

/**
 * Jumlah bintang capaian (0–5) untuk status ayat satu surah.
 * 0% = 0 bintang, 100% = 5 bintang, dibulatkan ke bintang terdekat.
 */
export function bintangCapaian(jumlahSelesai, jumlahAyat, maksimal = 5) {
  const total = Number(jumlahAyat);
  const batas = Math.max(0, Math.floor(Number(maksimal) || 0));
  if (!Number.isFinite(total) || total <= 0 || batas === 0) return 0;
  const selesai = Math.min(Math.max(Number(jumlahSelesai) || 0, 0), total);
  return Math.min(batas, Math.round((selesai / total) * batas));
}
