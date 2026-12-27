/**
 * masukan.js — Mesin kirim masukan pengguna (tanpa tampilan)
 * Modul ini hanya mengurus data: konstanta alamat, pemeriksaan isian,
 * penyusun JSON, id pengiriman yang tetap untuk isi yang sama, ringkasan
 * perangkat, dan pengiriman dengan batas waktu. Tampilan ada di app.js.
 *
 * Semua jawaban server dibaca dari JSON. Tidak ada data hafalan yang dikirim:
 * hanya nama panggilan (boleh kosong), isi masukan, versi aplikasi, dan
 * ringkasan perangkat.
 */

// Alamat publik lembar masukan (bukan rahasia). Cukup ganti di sini bila pindah.
export const ALAMAT_MASUKAN =
  'https://script.google.com/macros/s/AKfycbzPr6P20sQTvEBdtmuW7ENJQS3dSzwV-Q7k6MWdQFeMi1-hu6L7Ib0QNEwD2rPe6s-B5Q/exec';
export const NAMA_APLIKASI = 'Murajaah-play';
// text/plain wajib: dengan application/json peramban mengirim preflight CORS
// yang ditolak Google Apps Script.
export const JENIS_ISI = 'text/plain;charset=utf-8';
export const BATAS_WAKTU_MS = 20_000;
export const BATAS_NAMA = 40;
export const MIN_MASUKAN = 3;
export const BATAS_MASUKAN = 1000;

const KUNCI_ID = 'hafalan_juz30_masukan_id_v1';

/**
 * Periksa isian formulir. Nama panggilan boleh kosong, maks 40 karakter.
 * Masukan wajib, 3 sampai 1000 karakter (setelah spasi di ujung dibuang).
 * Mengembalikan { sah, galat: { nama?, masukan? }, nilai } — nilai sudah
 * dirapikan dan dipakai untuk menyusun JSON.
 */
export function periksaIsian({ nama = '', masukan = '' } = {}) {
  const namaBersih = String(nama ?? '').trim();
  const masukanBersih = String(masukan ?? '').trim();
  const galat = {};
  if (namaBersih.length > BATAS_NAMA) {
    galat.nama = `Nama panggilan maksimal ${BATAS_NAMA} karakter.`;
  }
  if (masukanBersih.length < MIN_MASUKAN) {
    galat.masukan = `Masukan minimal ${MIN_MASUKAN} karakter.`;
  } else if (masukanBersih.length > BATAS_MASUKAN) {
    galat.masukan = `Masukan maksimal ${BATAS_MASUKAN} karakter.`;
  }
  const sah = Object.keys(galat).length === 0;
  return { sah, galat, nilai: { nama: namaBersih, masukan: masukanBersih } };
}

function idAcak() {
  const c = globalThis.crypto;
  if (c?.randomUUID) return c.randomUUID();
  if (c?.getRandomValues) {
    const b = new Uint8Array(16);
    c.getRandomValues(b);
    return Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
}

function bacaSimpanan() {
  try {
    const teks = globalThis.localStorage?.getItem(KUNCI_ID);
    if (!teks) return null;
    const isi = JSON.parse(teks);
    return isi && typeof isi.tanda === 'string' && typeof isi.id === 'string' ? isi : null;
  } catch {
    return null;
  }
}

function tulisSimpanan(nilai) {
  try {
    globalThis.localStorage?.setItem(KUNCI_ID, JSON.stringify(nilai));
  } catch {
    // Penyimpanan penuh atau diblokir: id tetap sama selama halaman terbuka.
  }
}

const idPerIsi = new Map();

function tandaIsi({ nama, masukan, versi }) {
  return [nama, masukan, versi].join('\u0000');
}

/**
 * Id untuk satu isi kiriman. Isi yang sama (nama, masukan, versi) selalu
 * memakai id yang sama — termasuk setelah halaman dimuat ulang — supaya
 * kirim ulang tidak tercatat dua kali. Isi berbeda mendapat id acak baru.
 */
export function idUntukIsi(isian) {
  const tanda = tandaIsi(isian);
  const diMemori = idPerIsi.get(tanda);
  if (diMemori) return diMemori;
  const tersimpan = bacaSimpanan();
  if (tersimpan && tersimpan.tanda === tanda) {
    idPerIsi.set(tanda, tersimpan.id);
    return tersimpan.id;
  }
  if (idPerIsi.size > 4) idPerIsi.clear();
  const id = idAcak();
  idPerIsi.set(tanda, id);
  tulisSimpanan({ tanda, id });
  return id;
}

/**
 * Ringkasan perangkat untuk kolom "perangkat", mis. "Android 14, Chrome".
 * Sengaja tanpa nomor versi peramban dan tanpa user agent utuh.
 */
export function ringkasPerangkat(userAgent = '') {
  const ua = String(userAgent || '');
  let os = 'Tidak diketahui';
  let m;
  if ((m = /Android\s+([\d.]+)/.exec(ua))) {
    os = `Android ${m[1]}`;
  } else if (/iPhone|iPad|iPod/.test(ua)) {
    const versi = /OS\s+(\d+)[_\d]*\s+like/.exec(ua);
    const nama = /iPad/.test(ua) ? 'iPadOS' : 'iOS';
    os = versi ? `${nama} ${versi[1]}` : nama;
  } else if (/Windows NT/.test(ua)) {
    os = 'Windows';
  } else if (/Mac OS X/.test(ua)) {
    os = 'macOS';
  } else if (/CrOS/.test(ua)) {
    os = 'ChromeOS';
  } else if (/Linux/.test(ua)) {
    os = 'Linux';
  }

  let peramban = 'Tidak diketahui';
  if (/Edg\//.test(ua)) peramban = 'Edge';
  else if (/OPR\//.test(ua)) peramban = 'Opera';
  else if (/Firefox\//.test(ua)) peramban = 'Firefox';
  else if (/Chrome\//.test(ua)) peramban = 'Chrome';
  else if (/Safari\//.test(ua)) peramban = 'Safari';

  const bagian = [os, peramban].filter((x) => x && x !== 'Tidak diketahui');
  return bagian.length ? bagian.join(', ') : 'Tidak diketahui';
}

/**
 * Susun isi JSON kiriman dengan field sesuai spek MP-23:
 * id, aplikasi, nama, masukan, versi, perangkat, jebakan.
 * id boleh diberikan; bila tidak, dipakai idUntukIsi agar kirim ulang isi
 * yang sama memakai id yang sama.
 */
export function buatIsiJSON({
  nama = '',
  masukan = '',
  versi = '',
  perangkat,
  jebakan = '',
  id,
  userAgent,
} = {}) {
  const namaBersih = String(nama ?? '').trim();
  const masukanBersih = String(masukan ?? '').trim();
  const versiBersih = String(versi ?? '');
  const isi = {
    id: id || idUntukIsi({ nama: namaBersih, masukan: masukanBersih, versi: versiBersih }),
    aplikasi: NAMA_APLIKASI,
    nama: namaBersih,
    masukan: masukanBersih,
    versi: versiBersih,
    perangkat: String(
      perangkat ?? ringkasPerangkat(userAgent ?? globalThis.navigator?.userAgent ?? '')
    ),
    jebakan: String(jebakan ?? ''),
  };
  return JSON.stringify(isi);
}

class LewatBatas extends Error {}

/**
 * Pembuat pengirim. Bisa disuntik fetch tiruan untuk tes.
 * kirim(permintaan) mengembalikan salah satu:
 *   { status: 'terkirim', jawaban }  — jawaban JSON berisi ok: true
 *   { status: 'ditolak', jawaban }   — jawaban JSON berisi ok: false
 *   { status: 'gagal', sebab }       — 'offline' | 'batas waktu' | 'bukan json'
 *                                      | 'jaringan' | 'isian tidak sah'
 * Panggilan kedua saat pengiriman masih berjalan memakai pengiriman yang sama,
 * jadi hanya satu permintaan yang terkirim.
 */
export function buatPengirim({
  alamat = ALAMAT_MASUKAN,
  fetchFn = (...a) => globalThis.fetch(...a),
  navigatorObj = globalThis.navigator,
  batasWaktuMs = BATAS_WAKTU_MS,
} = {}) {
  let sedang = null;

  async function kirimSekali(permintaan = {}) {
    const isian = periksaIsian(permintaan);
    if (!isian.sah) {
      return { status: 'gagal', sebab: 'isian tidak sah', galat: isian.galat };
    }
    const isi = buatIsiJSON({
      nama: isian.nilai.nama,
      masukan: isian.nilai.masukan,
      versi: permintaan.versi,
      perangkat: permintaan.perangkat,
      jebakan: permintaan.jebakan,
      id: permintaan.id,
      userAgent: navigatorObj?.userAgent ?? '',
    });

    const kendali = new AbortController();
    let lewatBatas = false;
    let pengatur;
    const batas = new Promise((_, tolak) => {
      pengatur = setTimeout(() => {
        lewatBatas = true;
        kendali.abort();
        tolak(new LewatBatas('batas waktu'));
      }, batasWaktuMs);
    });

    try {
      const jawaban = await Promise.race([
        fetchFn(alamat, {
          method: 'POST',
          headers: { 'Content-Type': JENIS_ISI },
          body: isi,
          signal: kendali.signal,
        }),
        batas,
      ]);
      const teks = await jawaban.text();
      let data;
      try {
        data = JSON.parse(teks);
      } catch {
        return { status: 'gagal', sebab: 'bukan json' };
      }
      if (data && data.ok === true) return { status: 'terkirim', jawaban: data };
      if (data && data.ok === false) return { status: 'ditolak', jawaban: data };
      return { status: 'gagal', sebab: 'jawaban tidak dikenal', jawaban: data };
    } catch (e) {
      if (e instanceof LewatBatas || lewatBatas || e?.name === 'AbortError') {
        return { status: 'gagal', sebab: 'batas waktu' };
      }
      if (navigatorObj && navigatorObj.onLine === false) {
        return { status: 'gagal', sebab: 'offline' };
      }
      return { status: 'gagal', sebab: 'jaringan' };
    } finally {
      clearTimeout(pengatur);
    }
  }

  function kirim(permintaan) {
    if (sedang) return sedang;
    sedang = kirimSekali(permintaan).finally(() => {
      sedang = null;
    });
    return sedang;
  }

  kirim.sedangMengirim = () => Boolean(sedang);
  return kirim;
}

export const kirimMasukan = buatPengirim();
