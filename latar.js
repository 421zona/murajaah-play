/**
 * latar.js — Latar halaman yang terbuka seiring progres hafalan.
 * Fungsi murni tanpa DOM: daftar latar, syarat buka, dan hitung kemajuan.
 */

export const LATAR_BAWAAN = 'kertas';

/** Urutan tampil di Pengaturan. `syarat: null` berarti terbuka sejak awal. */
export const DAFTAR_LATAR = [
  { id: 'kertas', nama: 'Pesawat Kertas', syarat: null },
  { id: 'taman', nama: 'Mobil-Mobilan', syarat: { jenis: 'ayat', jumlah: 3 } },
  { id: 'langit', nama: 'Panahan', syarat: { jenis: 'surah', jumlah: 1 } },
  { id: 'senja', nama: 'Renang', syarat: { jenis: 'ayat', jumlah: 20 } },
  { id: 'malam', nama: 'Layang-Layang', syarat: { jenis: 'surah', jumlah: 8 } },
  { id: 'fajar', nama: 'Sepeda', syarat: { jenis: 'surah', jumlah: 20 } },
];

export const ID_LATAR = DAFTAR_LATAR.map((latar) => latar.id);

/** Jumlah ayat hafal dan surah penuh dari progres. */
export function hitungKemajuan(progress, surahList) {
  let ayat = 0;
  let surah = 0;
  for (const surahItem of surahList || []) {
    const daftarAyat = Array.isArray(surahItem?.ayat) ? surahItem.ayat : [];
    if (daftarAyat.length === 0) continue;
    let penuh = true;
    for (const ayah of daftarAyat) {
      const entri = progress?.[surahItem.id]?.[String(ayah.nomor)];
      if (entri?.status === 'hafal') ayat += 1;
      else penuh = false;
    }
    if (penuh) surah += 1;
  }
  return { ayat, surah };
}

/** Apakah kemajuan sudah memenuhi syarat sebuah latar. */
export function memenuhiSyarat(syarat, kemajuan) {
  if (!syarat) return true;
  const nilai = syarat.jenis === 'surah' ? kemajuan.surah : kemajuan.ayat;
  return nilai >= syarat.jumlah;
}

/** Sisa yang masih dibutuhkan; 0 berarti sudah terbuka. */
export function sisaSyarat(syarat, kemajuan) {
  if (!syarat) return 0;
  const nilai = syarat.jenis === 'surah' ? kemajuan.surah : kemajuan.ayat;
  return Math.max(0, syarat.jumlah - nilai);
}

/** Satuan sisa untuk teks pengingat: "3 ayat lagi" atau "2 surah lagi". */
export function satuanSyarat(syarat) {
  return syarat?.jenis === 'surah' ? 'surah' : 'ayat';
}
