/**
 * halaman.js — Halaman mushaf yang terisi ayat demi ayat di mode Susun.
 * Hanya mengurus tampilan; ayat mana yang sudah tertulis ditentukan pemanggil.
 */

const DURASI_TERBANG_MS = 750;

/**
 * Gambar isi halaman. Ayat yang belum tertulis tampil sebagai tempat kosong bernomor,
 * hanya sampai ayat aktif atau ayat tertulis terakhir.
 * @param tulisTeks (el, ayat) => void — penulis teks Arab (termasuk warna tajwid)
 */
export function renderIsiHalaman(wadah, { surah, tertulis, indexAktif, angka, tulisTeks }) {
  const batas = Math.max(indexAktif, surah.ayat.findLastIndex((a) => tertulis(a.nomor)));
  wadah.replaceChildren();
  surah.ayat.slice(0, batas + 1).forEach((ayat, index) => {
    const el = document.createElement('span');
    el.className = 'halaman-ayat';
    el.dataset.nomor = String(ayat.nomor);
    el.classList.toggle('is-aktif', index === indexAktif);

    const teks = document.createElement('span');
    if (tertulis(ayat.nomor)) {
      teks.className = 'halaman-teks';
      tulisTeks(teks, ayat);
    } else {
      teks.className = 'halaman-kosong';
      teks.setAttribute('aria-label', `Ayat ${ayat.nomor} belum ditulis`);
      teks.setAttribute('role', 'img');
    }

    const tanda = document.createElement('span');
    tanda.className = 'halaman-nomor';
    tanda.textContent = `﴿${angka(ayat.nomor)}﴾`;
    el.append(teks, '\u00a0', tanda, ' '); // spasi tak terputus: nomor menempel pada ayatnya
    wadah.append(el);
  });
}

/** Gulir isi halaman (bukan layar) sampai ayat aktif terlihat. */
export function gulirKeAyatAktif(wadah) {
  const aktif = wadah.querySelector('.is-aktif');
  if (!aktif) return;
  const kotak = wadah.getBoundingClientRect();
  const baris = [...aktif.getClientRects()].pop();
  if (baris) wadah.scrollTop += baris.bottom - kotak.bottom + 8;
}

/**
 * Terbangkan ayat yang baru disusun dari `asal` ke tempatnya di halaman.
 * Selalu selesai (resolve), juga bila animasi dimatikan atau dibatalkan.
 */
export async function terbangkanAyat(wadah, asal) {
  const teks = wadah.querySelector('.is-aktif .halaman-teks');
  if (!teks || !teks.animate) return;
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

  const kotakWadah = wadah.getBoundingClientRect();
  const kotakTeks = teks.getBoundingClientRect();
  const tujuanY = Math.max(kotakTeks.top, kotakWadah.top) + Math.min(kotakTeks.height, kotakWadah.height) / 2;
  const tujuanX = kotakTeks.left + kotakTeks.width / 2;

  const bayangan = document.createElement('div');
  bayangan.className = 'ayat-terbang';
  bayangan.setAttribute('aria-hidden', 'true');
  bayangan.textContent = teks.textContent;
  document.body.append(bayangan);
  const x = asal.left + asal.width / 2;
  const y = asal.top + asal.height / 2;
  const di = (px, py, skala) => `translate(${px}px, ${py}px) translate(-50%, -50%) scale(${skala})`;

  const opsi = { duration: DURASI_TERBANG_MS, easing: 'cubic-bezier(0.4, 0, 0.2, 1)', fill: 'backwards' };
  teks.animate([{ opacity: 0 }, { opacity: 0, offset: 0.8 }, { opacity: 1 }], opsi);
  const terbang = bayangan.animate(
    [
      { transform: di(x, y, 1), opacity: 1 },
      { transform: di(tujuanX, tujuanY, 0.7), opacity: 1, offset: 0.85 },
      { transform: di(tujuanX, tujuanY, 0.7), opacity: 0 },
    ],
    opsi
  );
  await terbang.finished.catch(() => {});
  bayangan.remove();
}
