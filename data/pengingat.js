/**
 * pengingat.js — Pengingat harian lewat kalender HP (tanpa tampilan)
 * Menyusun berkas kalender (.ics) berisi satu acara 15 menit yang berulang
 * setiap hari pada jam yang dipilih pengguna, dengan alarm tepat waktu.
 *
 * Semua di perangkat: tidak ada permintaan ke luar, tidak ada izin notifikasi,
 * tidak ada server. Waktunya "jam lokal tanpa zona" (floating time) supaya
 * ponsel memakai jam setempat apa adanya.
 */

export const PENGINGAT_UID = 'murajaah-pengingat@421zona';
export const PENGINGAT_NAMA_BERKAS = 'murajaah-pengingat.ics';
export const PENGINGAT_JAM_BAWAAN = '18:30';
export const PENGINGAT_DURASI_MENIT = 15;
export const PENGINGAT_RINGKASAN = 'Murajaah hafalan Juz 30';
export const PENGINGAT_KETERANGAN =
  'Waktunya murajaah hafalan. Buka Murajaah-play lalu ulang ayat hari ini.';
export const PENGINGAT_KETERANGAN_MATI =
  'Untuk mematikan, hapus acaranya di kalender.';

const encoder = new TextEncoder();

/** Benar bila jam berbentuk HH:MM 24 jam yang sah (00:00 sampai 23:59). */
export function jamPengingatSah(jam) {
  return typeof jam === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(jam);
}

function duaDigit(n) {
  return String(n).padStart(2, '0');
}

/** Tanggal lokal menjadi YYYYMMDD. */
export function tanggalIcs(tanggal) {
  return `${tanggal.getFullYear()}${duaDigit(tanggal.getMonth() + 1)}${duaDigit(
    tanggal.getDate()
  )}`;
}

/** Waktu lokal tanpa zona menjadi YYYYMMDDTHHMMSS. */
export function waktuLokalIcs(tanggal) {
  return (
    tanggalIcs(tanggal) +
    `T${duaDigit(tanggal.getHours())}${duaDigit(tanggal.getMinutes())}${duaDigit(
      tanggal.getSeconds()
    )}`
  );
}

/** Waktu UTC menjadi YYYYMMDDTHHMMSSZ. */
export function waktuUtcIcs(tanggal) {
  return (
    `${tanggal.getUTCFullYear()}${duaDigit(tanggal.getUTCMonth() + 1)}${duaDigit(
      tanggal.getUTCDate()
    )}` +
    `T${duaDigit(tanggal.getUTCHours())}${duaDigit(tanggal.getUTCMinutes())}${duaDigit(
      tanggal.getUTCSeconds()
    )}Z`
  );
}

/** Teks bebas: garis miring balik, koma, titik koma, dan baris baru dilindungi. */
export function escapeTeksIcs(nilai) {
  return String(nilai ?? '')
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\r\n|\r|\n/g, '\\n');
}

function panjangOktet(teks) {
  return encoder.encode(teks).length;
}

/**
 * Lipat satu baris .ics menjadi potongan paling banyak 75 oktet; sambungan
 * diawali satu spasi (RFC 5545). Tidak pernah memotong di tengah huruf.
 */
export function lipatBarisIcs(baris, batas = 75) {
  if (panjangOktet(baris) <= batas) return baris;
  const hasil = [];
  let sisa = baris;
  let pertama = true;
  while (sisa.length > 0) {
    const ruang = pertama ? batas : batas - 1;
    let ambil = 0;
    let oktet = 0;
    for (const huruf of sisa) {
      const n = panjangOktet(huruf);
      if (oktet + n > ruang) break;
      oktet += n;
      ambil += huruf.length;
    }
    if (ambil === 0) ambil = [...sisa][0].length;
    hasil.push((pertama ? '' : ' ') + sisa.slice(0, ambil));
    sisa = sisa.slice(ambil);
    pertama = false;
  }
  return hasil.join('\r\n');
}

/**
 * Susun berkas kalender. jam = 'HH:MM' (wajib sah), tanggal = hari mulai
 * (bawaan hari ini), sekarang = dipakai untuk DTSTAMP (bawaan saat ini).
 */
export function buatPengingatIcs({
  jam = PENGINGAT_JAM_BAWAAN,
  tanggal = new Date(),
  sekarang = new Date(),
  durasiMenit = PENGINGAT_DURASI_MENIT,
} = {}) {
  if (!jamPengingatSah(jam)) {
    throw new RangeError(`Jam pengingat tidak sah: ${jam}`);
  }
  const [jamAngka, menitAngka] = jam.split(':').map(Number);
  const mulai = new Date(
    tanggal.getFullYear(),
    tanggal.getMonth(),
    tanggal.getDate(),
    jamAngka,
    menitAngka,
    0,
    0
  );
  const selesai = new Date(mulai.getTime() + durasiMenit * 60 * 1000);

  const baris = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Murajaah-play//Pengingat Harian//ID',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `UID:${PENGINGAT_UID}`,
    `DTSTAMP:${waktuUtcIcs(sekarang)}`,
    `DTSTART:${waktuLokalIcs(mulai)}`,
    `DTEND:${waktuLokalIcs(selesai)}`,
    'RRULE:FREQ=DAILY',
    `SUMMARY:${escapeTeksIcs(PENGINGAT_RINGKASAN)}`,
    `DESCRIPTION:${escapeTeksIcs(PENGINGAT_KETERANGAN)}`,
    'BEGIN:VALARM',
    'ACTION:DISPLAY',
    'TRIGGER:PT0S',
    `DESCRIPTION:${escapeTeksIcs(PENGINGAT_RINGKASAN)}`,
    'END:VALARM',
    'END:VEVENT',
    'END:VCALENDAR',
  ];
  return baris.map((b) => lipatBarisIcs(b)).join('\r\n') + '\r\n';
}

/** Berkas kalender di perangkat; dipakai untuk menu berbagi. */
export function buatBerkasKalender(isi, nama = PENGINGAT_NAMA_BERKAS) {
  return new File([isi], nama, { type: 'text/calendar' });
}

/** Unduh langsung (unduh bawaan: Blob + tautan sementara). */
function unduhBawaan(isi, nama) {
  if (typeof document === 'undefined' || typeof URL?.createObjectURL !== 'function') {
    return false;
  }
  const blob = new Blob([isi], { type: 'text/calendar;charset=utf-8' });
  const alamat = URL.createObjectURL(blob);
  const tautan = document.createElement('a');
  tautan.href = alamat;
  tautan.download = nama;
  tautan.rel = 'noopener';
  document.body.appendChild(tautan);
  tautan.click();
  tautan.remove();
  setTimeout(() => URL.revokeObjectURL(alamat), 4000);
  return true;
}

/**
 * Kirim berkas kalender: lewat menu berbagi (navigator.share) bila peramban
 * menerima berkas, kalau tidak unduh. Hasil: 'dibagikan', 'dibatalkan',
 * 'diunduh', atau 'gagal'. Membatalkan menu berbagi bukan kegagalan.
 */
export async function kirimBerkasKalender({
  isi,
  nama = PENGINGAT_NAMA_BERKAS,
  nav,
  unduh = unduhBawaan,
} = {}) {
  const peramban = nav ?? (typeof navigator === 'undefined' ? null : navigator);
  const bisaBagikanBerkas = (() => {
    if (!peramban || typeof peramban.share !== 'function') return false;
    if (typeof peramban.canShare !== 'function') return false;
    try {
      return Boolean(peramban.canShare({ files: [buatBerkasKalender(isi, nama)] }));
    } catch {
      return false;
    }
  })();

  if (bisaBagikanBerkas) {
    try {
      await peramban.share({
        files: [buatBerkasKalender(isi, nama)],
        title: 'Pengingat murajaah',
      });
      return 'dibagikan';
    } catch (error) {
      if (error && error.name === 'AbortError') return 'dibatalkan';
      // Menu berbagi gagal karena sebab lain: tetap sediakan unduhan.
    }
  }

  try {
    const hasil = await unduh(isi, nama);
    return hasil === false ? 'gagal' : 'diunduh';
  } catch {
    return 'gagal';
  }
}
