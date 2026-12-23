/**
 * rak.js — Rak "Mushaf Saya": layar awal berisi 37 surah sebagai buku kecil
 * yang terisi seiring ayat tertulis. Hanya tampilan; tidak menyimpan apa pun.
 */

/**
 * Pilih ayat untuk dilanjutkan: ayat pertama yang belum tertulis mulai dari `mulai`,
 * lalu dari awal surah. Surah yang sudah penuh dibuka dari ayat pertama.
 */
export function indexLanjut(surah, tertulis, mulai = 0) {
  const kosong = (ayat, index) => index >= mulai && !tertulis(surah.id, ayat.nomor);
  const maju = surah.ayat.findIndex(kosong);
  if (maju !== -1) return maju;
  return Math.max(0, surah.ayat.findIndex((ayat) => !tertulis(surah.id, ayat.nomor)));
}

export function jumlahTertulis(surah, tertulis) {
  return surah.ayat.filter((ayat) => tertulis(surah.id, ayat.nomor)).length;
}

function elemen(tag, kelas, teks = '') {
  const el = document.createElement(tag);
  el.className = kelas;
  el.textContent = teks;
  return el;
}

export function renderRak(wadah, { surahs, tertulis, saatDipilih }) {
  wadah.replaceChildren(
    ...surahs.map((surah) => {
      const total = surah.ayat.length;
      const jumlah = jumlahTertulis(surah, tertulis);
      const penuh = jumlah === total;

      const buku = elemen('button', 'buku');
      buku.type = 'button';
      buku.dataset.surah = surah.id;
      buku.classList.toggle('is-penuh', penuh);
      buku.setAttribute(
        'aria-label',
        penuh ? `${surah.nama}, sudah penuh` : `${surah.nama}, ${jumlah} dari ${total} ayat`
      );

      const sampul = elemen('span', 'buku-sampul');
      const isi = elemen('span', 'buku-isi');
      isi.style.height = `${(jumlah / total) * 100}%`;
      const arab = elemen('span', 'buku-arab', surah.namaArab);
      arab.lang = 'ar';
      arab.dir = 'rtl';
      sampul.append(isi, arab);

      buku.append(
        sampul,
        elemen('span', 'buku-nama', surah.nama),
        elemen('span', 'buku-jumlah tabular-nums', penuh ? '★ Penuh' : `${jumlah}/${total}`)
      );
      buku.addEventListener('click', () => saatDipilih(surah));
      return buku;
    })
  );
}
