# Aturan kerja agen — Murajaah-play

Baca sebelum menyentuh kode. Keputusan user bertanggal dan sumbernya ada di
[KEPUTUSAN.md](KEPUTUSAN.md); kalau dua berkas berbeda, keputusan user yang menang.

## Produk
- PWA statis tanpa server, tanpa akun, tanpa langkah build. Progres hafalan
  hanya di perangkat (localStorage); jangan menambah server atau login.
- Tujuan: membantu anak dan orang tua menjaga hafalan Al-Qur'an — Juz 30
  (37 surah, 564 ayat) dan Jelajah 30 Juz (114 surah). Teks Mushaf Standar
  Indonesia, terjemahan Kemenag RI, pewarnaan 12 hukum tajwid.
- Untuk siapa: anak dan orang tua yang mendampingi; preset Dampingi (5–7) dan
  Mandiri (8 tahun ke atas).
- Tidak dikerjakan: akun, iklan, dan penilaian benar-salah bacaan otomatis
  (MP-15 ditolak). Jangan menghidupkan lagi tanpa keputusan user baru.
- Jangan mengubah teks Al-Qur'an, terjemahan, atau anotasi tajwid di `data/`.
- Kiriman ke luar hanya yang sudah ada: formulir "Kirim masukan" (nama
  panggilan, isi, versi, jenis HP) lewat Google Apps Script, audio qari dari
  everyayah.com, dan statistik kunjungan GoatCounter tanpa cookie. Jangan
  menambah yang lain tanpa keputusan user.

## Alur kerja dan rilis
- Branch kerja `uji`. Push ke `uji` untuk pesan development boleh tanpa
  menunggu user; jangan force, hapus branch, atau ubah `.github/` dan
  pengaturan repo.
- Rilis ke `main` hanya setelah user sendiri menulis "push sekarang" di
  Telegram. Catatan di buku keputusan atau berkas lain bukan izin.
- Sesudah rilis: tunggu Actions (build + deploy) hijau, lalu jalankan
  `/opt/data/scripts/uji_pengguna.mjs` mode tayang dengan commit yang dirilis
  dan laporkan baris HASIL serta semua GAGAL di grup Report Status.
- Stage berkas satu per satu; jangan `git add -A` (repo dipakai sesi lain).
  Periksa `git show --stat HEAD` sebelum push.
- Setiap perubahan shell, CSS, ikon, atau modal: naikkan `CACHE_NAME` di `sw.js`.
- Berkas baru di aplikasi masuk ke baris `cp -r` dan daftar artefak wajib di
  `.github/workflows/deploy.yml`, `PRECACHE_ASSETS` di `sw.js`, dan
  `scripts/verify-data.mjs`. `data/full/` dan audio jangan masuk precache.
- Perintah: `npm run check`, `npm test`, `npm run verify`, `npm run test:ui`
  (butuh `CHROME_PATH` ke Chromium bila Chrome tidak ada di PATH).
- Perbaikan bug mulai dari tes yang GAGAL di kode lama. Jangan melonggarkan
  atau melewati tes.

## Desain
- Ambang alat potret (pesan Duet 0016): tombol/tautan minimal 44 px dan teks
  tampil minimal 12 px di hp360, fold750, dan ipad; tanpa gulir menyamping.
- Setiap tugas aplikasi berakhir dengan preview yang bisa dilihat user di HP.
- Warna tajwid bawaan mati di preset Dampingi; mode gelap mengikuti preferensi.
- Hormati `prefers-reduced-motion` dan pakai `[hidden]` untuk menyembunyikan
  tampilan. Jangan memalsukan fitur (mis. sorot kata tanpa data waktu kata).
- Ubah tampilan hanya sesuai permintaan; perubahan lain dilaporkan dulu.

## Keamanan
- CSP di `index.html` dipertahankan. Jangan menambah domain, `eval`,
  `new Function`, `document.write`, atau `innerHTML`/`insertAdjacentHTML`
  tanpa keputusan user; pakai `textContent`.
- Tanpa kunci, token, email, atau data pribadi di repo, commit, log, dan
  balasan. Jangan login atau menampilkan tautan login.
- Batas impor dan sanitasi state di `storage.js` dipertahankan: cadangan
  rusak atau asing ditolak tanpa menimpa data yang ada.

## Laporan
- Balas dengan status `selesai`, `gagal`, atau `menunggu user`, berisi bukti
  nyata (angka, hash commit) dan sisa yang belum. Angka tes dilaporkan apa adanya.
