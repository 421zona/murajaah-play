# Murajaah-play — Hafalan, Muraja'ah & Jelajah

PWA statis untuk latihan hafalan **Juz 30** (37 surah, 564 ayat) dengan teks
**Mushaf Standar Indonesia**, terjemahan **Kemenag RI**, dan pewarnaan hukum
**tajwid**. Ringan, tanpa akun, dan **progres tetap tanpa server**: seluruh
progres hafalan hanya tersimpan di perangkat. Satu-satunya yang dikirim ke luar
adalah isian formulir "Kirim masukan" di Pengaturan yang ditulis pengguna
sendiri (nama panggilan, isi masukan, versi aplikasi, dan jenis HP) — tidak ada
data hafalan yang ikut terkirim. Bisa dipakai offline setelah
dibuka pertama kali. Mulai versi 2.3.0 tersedia **Jelajah 30 Juz**: seluruh
114 surah dapat dibaca dan dilatih, dengan data surah 1–77 dimuat saat dipilih.

- Aplikasi: <https://421zona.github.io/murajaah-play/>
- Data & versi: Juz 30 offline, Jelajah 30 Juz, audio qari, versi data `2.4.0`

## Fitur

- **Empat mode latihan**: Susun Ayat (game menyusun potongan), Baca Penuh,
  Sembunyi Potong (cloze), dan Uji Ayat.
- **Panduan awal**: tiga kartu singkat tampil otomatis saat pertama membuka
  aplikasi dan tidak muncul lagi setelah dilewati/diselesaikan. Kartu pertama
  bertanya **Untuk siapa?** dengan tiga pilihan besar: Anak 5–7 tahun
  (Dampingi), Anak 8 tahun ke atas (Mandiri), dan Dewasa (Mandiri). Ketukan
  langsung memasang preset lewat jalur yang sama dengan Pengaturan; **Lewati**
  memakai bawaan Dampingi. Kartu berikutnya menjelaskan cara belajar sesuai
  preset dan menyebut progres tersimpan di perangkat ini. Panduan bisa dibaca
  ulang kapan saja lewat **Pengaturan → Cara pakai**; pilihan yang sedang
  dipakai ditandai. Usia atau nama tidak disimpan.
- **Warna tajwid** untuk 12 hukum bacaan (ghunnah, idgham, ikhfa, iqlab,
  qalqalah, mad wajib/jaiz/arid/lazim) dengan legenda warna dan tombol
  aktif/mati.
- **Terjemahan Kemenag** per ayat, termasuk catatan kaki untuk ayat yang
  memiliki keterangan.
- **Bismillah** ditampilkan pada awal setiap surah.
- **Progres lokal**: skor, status hafal/ulang/belum, ayat terakhir, dan
  preferensi disimpan di perangkat (localStorage). Tersedia ekspor/impor JSON
  untuk cadangan.
- **Pengingat cadangan**: bila sudah 7 hari sejak ekspor terakhir (atau belum
  pernah) dan ada progres hafalan, muncul pengingat kecil yang bisa ditutup;
  tombol "Simpan cadangan" memakai ekspor JSON yang sama.
- **Muraja'ah hari ini**: ayat yang ditandai hafal dijadwalkan ulang setelah
  1, 3, 7, 14, lalu 30 hari; ayat yang lupa langsung masuk antrean. Sesi
  maksimal 10 ayat: baca dari ingatan, lihat, lalu jawab Lupa atau Ingat.
- **Bintang mingguan**: deretan tujuh bintang di layar Hafalanku menandai
  hari-hari yang ada latihan. Tanggal latihan disimpan terpisah (60 hari
  terakhir), jadi mengulang ayat yang sama di hari lain tidak memadamkan
  bintang hari sebelumnya. Latihan surah di luar Juz 30 juga ikut menyalakan
  bintang; hadiah latar dan ★ surah tetap khusus Juz 30. Bila latihan hari
  berturut-turut sampai hari ini 2 hari atau lebih, muncul tulisan
  "3 hari berturut-turut" di bawah deretan bintang; bila terputus tidak ada
  tulisan apa pun.
- **Latar halaman**: enam latar kegiatan yang terbuka seiring hafalan —
  Pesawat Kertas, Mobil-Mobilan (3 ayat), Panahan (1 surah penuh), Renang
  (20 ayat), Layang-Layang (8 surah penuh), dan Sepeda (20 surah penuh).
  Pilihan ada di Pengaturan; latar tidak mengubah warna kartu atau teks, dan
  ikut tersimpan di cadangan.
- **Beranda**: barisan Juz di layar awal. Juz 30 langsung tersedia; juz lain
  muncul setelah ada surah yang diunduh. Daftar surah tertutup secara default;
  ketuk Juz untuk membukanya tepat di bawah barisan Juz (tanpa pindah halaman),
  lalu ketuk lagi atau tekan **Tutup** untuk menutupnya. Semua Juz memakai
  kartu buku yang sama: Juz 30 menampilkan 37 buku dengan progres; juz lain
  menampilkan buku surah dengan rentang ayat dan status **Tersimpan/Unduh**.
  Begitu surah luar Juz 30 punya progres hafalan, meta kartunya berubah menjadi
  progres seperti Juz 30 (mis. `1/7`), dan menjadi **★ Penuh** saat selesai.
- **Hafalanku**: ringkasan progres, bintang mingguan, dan tombol besar untuk
  melanjutkan. Daftar surah Juz 30 tidak lagi selalu tampil di sini; daftar itu
  muncul di Beranda setelah Juz 30 diketuk.
- **Jelajah 30 Juz**: tombol di Beranda membuka katalog 114 surah per juz.
  Surah 78–114 (Juz 30) langsung tersedia offline; surah 1–77 diunduh sekali saat
  dibuka, lalu tersimpan di cache untuk sesi berikutnya. Pilihan juz menampilkan
  rentang ayat bila satu surah melintasi beberapa juz (mis. Al-Baqarah di Juz
  1–3). Hadiah bintang dan latar tetap khusus Juz 30.
- **Mode Anak** (Pengaturan → Mode Anak), dua preset:
  - **Dampingi 5–7** (bawaan instalasi baru): latihan Susun dan Baca, huruf Mudah
    dibaca ukuran besar, tanpa warna tajwid, panduan pendamping, dan rak berisi
    6 surah dengan tombol "Semua surah" untuk membuka ke-37 surah.
  - **Mandiri 8+**: semua latihan (+ Sembunyi dan Uji), huruf Mushaf ukuran
    sedang, warna tajwid, dan rak 37 surah. Pengguna lama tetap di preset ini
    dengan preferensi yang sudah tersimpan.
- **Halaman mushaf**: di mode Susun, ayat yang selesai disusun berpindah ke
  halaman bergaya mushaf, sehingga surah terisi ayat demi ayat.
  Pita judulnya memuat nama Arab surah, pemisah `|`, dan artinya; di kaki
  halaman ada 5 bintang capaian yang terisi sesuai persentase ayat surah itu.
- **Dua gaya huruf**: Mushaf (LPMQ Isep Misbah, standar Kemenag) dan Mudah
  dibaca (Noto Naskh Arabic).
- **Dengar ayat**: audio per ayat untuk seluruh surah. Juz 30 diunduh sekali
  sebagai satu paket (±51,2 MB); surah 1–77 diunduh per surah. Modal audio
  menampilkan ukuran, perkiraan waktu, progres, dan tombol batal; setelah selesai
  audio bisa diputar offline. Lihat [Audio qari](#audio-qari).
- **PWA offline-first**: service worker menyimpan shell, data Juz 30, ikon, dan
  font. Audio disimpan terpisah di cache audio saat diunduh, bukan saat
  pemasangan. Berkas surah 1–77 disimpan saat pertama dibuka dan tersedia lagi
  offline.
- **Statistik kunjungan**: GoatCounter (`murajaahplay.goatcounter.com`) — tanpa
  cookie, tanpa data pribadi, dan tidak dimuat saat offline. Tidak ada iklan.
  Skrip pihak ketiga satu-satunya di aplikasi ini, dipin ke `count.v5.js` dengan
  SRI; memperbarui versinya berarti mengganti URL dan hash `integrity` sekaligus.

## Sumber data dan lisensi

| Bagian | Sumber | Lisensi / ketentuan |
| --- | --- | --- |
| Teks Arab | Mushaf Standar Indonesia (Kemenag), rasm usmani | Tanpa hak cipta — PMA 44/2016 Pasal 8 |
| Terjemahan | Kemenag RI via QuranEnc.com, edisi `indonesian_affairs` v1.0.1 | QuranEnc.com: atribusi, tanpa perubahan/penambahan/penghapusan |
| Anotasi tajwid | Kode Pintar — `kodepandai/colorful-quran` | MIT (Copyright © 2021 Kode Pintar), dihitung ulang untuk teks MSI |
| Arti per kata | QuranWBW.com — Greentech Apps Foundation | Atribusi; dipakai untuk latihan pendidikan gratis/non-komersial, bukan paket data mentah |
| Font Mushaf | LPMQ Isep Misbah (Kemenag) | Gratis untuk aplikasi Al-Qur'an |
| Font Mudah dibaca | Noto Naskh Arabic (Google) | SIL Open Font License 1.1 |

Kode aplikasi: hak cipta 421zona (lihat [`LICENSE`](LICENSE)).
Atribusi juga ditampilkan di bagian bawah Pengaturan. Teks lisensi pihak ketiga
lengkap ada di [`THIRD_PARTY_NOTICES.md`](THIRD_PARTY_NOTICES.md). Anotasi
tajwid adalah alat bantu belajar, **bukan pengganti bimbingan guru**; koreksi
bacaan tetap merujuk pada guru/tilawah.

Data teks diambil dari mirror statis
[`quran-json`](https://quran-json.risanb.com/) (`text/kemenag` dan
`translations/id-affairs`) agar dapat diverifikasi tanpa API berbayar.

## Audio qari

Tombol **Dengar** di mode Susun dan Baca memutar bacaan ayat yang sedang aktif.
Audio tidak pernah diputar otomatis dan tidak menyorot kata, karena tidak ada
data waktu per kata.

- Qari: Mishary Rashid Alafasy, dari [EveryAyah.com](https://everyayah.com/)
  (`Alafasy_128kbps`).
- **Langsung memutar**: saat online, ketukan **Dengar** memutar ayat yang sedang
  aktif saja (±100 KB) tanpa modal dan tanpa mengunduh paket, berlaku untuk
  semua surah. Ayat yang pernah diputar tersimpan di cache audio, jadi bisa
  diputar lagi saat offline.
- **Offline**: ayat yang belum tersimpan menjawab "Audio belum tersedia offline.
  Unduh dulu, ya." tanpa membuka modal.
- Setelah memutar tanpa unduhan, muncul satu tombol teks kecil **Unduh untuk
  offline (51,2 MB)** di bawah baris Dengar (paket Juz 30; surah 1–77 memakai
  ukuran surahnya). Ketukan membuka modal unduhan, dan tombol tidak tampil bila
  paket atau surahnya sudah terunduh.
- **Juz 30**: satu paket berisi 37 surah (564 ayat), ±51,2 MB, diunduh sekali
  lewat modal **Unduh paket**. Setelah selesai, seluruh audio Juz 30 bisa
  diputar offline.
- **Surah 1–77**: unduh per surah dari modal audio (mis. Al-Fatihah ±0,8 MB,
  Al-Baqarah ±111 MB), atau pilih **Putar online** di modal bila hanya ingin
  mendengar. Tombol unduh menampilkan ukuran, perkiraan waktu, progres, dan
  bisa dibatalkan lalu dilanjutkan.
- Audio disimpan di Cache API `hafalan-juz30-audio-v1`, terpisah dari cache
  aplikasi, sehingga tidak ikut terhapus saat versi aplikasi naik.
- Sumber dan catatan hak cipta: [`audio/README.md`](audio/README.md).

## Struktur

```text
index.html              UI dan pengaturan
style.css               tema terang/gelap, font, warna tajwid
app.js                  logika aplikasi, renderer, game, PWA
tajwid.js               segmen warna tajwid + offset potongan
storage.js              persistensi localStorage, ekspor/impor JSON
sfx.js                  efek suara sintetis
sw.js                   service worker (cache shell, data, font)
data/katalog.json       katalog ringan 114 surah + pemetaan 30 juz
data/full/surah-*.json  teks surah 1–77 untuk Jelajah (dimuat saat dibuka)
data/juz30-*.json       teks, terjemahan, potongan, anotasi tajwid Juz 30
fonts/                  font Arab lokal (TTF/WOFF2)
audio/                  catatan sumber audio qari (MP3 tidak dibundel)
scripts/verify-data.mjs validasi data + aset shell
tests/                  unit test (node:test)
```

Pembagian data:

- `katalog.json` — metadata 114 surah, pemetaan juz, jalur berkas teks, dan ukuran audio.
- `full/surah-001.json` … `full/surah-077.json` — teks lengkap surah 1–77,
  satu berkas per surah, dimuat saat dipilih dari Jelajah 30 Juz.
- `juz30-sample.json` — surah 78 (An-Naba'), level contoh.
- `juz30-tengah.json` — surah 79–92.
- `juz30-ramah-anak.json` — surah 93–114.

Setiap ayat memuat `nomor`, `arab`, `terjemahan`, `potongan` (kata + arti),
`tajwid` (rentang aturan), dan `catatan` bila ada. Data Juz 30 tetap utuh di
tiga berkas lama agar pembaruan tidak mengubah progres pengguna.

## Menjalankan lokal

Tidak ada dependensi runtime. Butuh Python 3 untuk server statis dan Node.js
untuk test.

```bash
python3 -m http.server 8811 --bind 127.0.0.1
# buka http://127.0.0.1:8811/index.html
```

## Test dan verifikasi

```bash
npm run check   # node --check app.js sfx.js tajwid.js storage.js sw.js
npm test        # test logika: data, potongan, tajwid, jadwal muraja'ah, cadangan, aset, font
npm run verify  # validasi 114 surah / 6.236 ayat + rujukan aset
npm ci && npm run test:ui  # alur sesi muraja'ah di browser (butuh Chrome)
```

Test memeriksa antara lain:

- 37 surah bernomor 78–114, 564 ayat, tanpa duplikasi.
- Katalog 114 surah; teks 77 surah Jelajah (5.672 ayat) dan total 6.236 ayat.
- Setiap ayat punya teks Arab, terjemahan, potongan, dan anotasi tajwid yang
  valid serta tidak bertumpang.
- Potongan kata menyusun kembali teks ayat secara utuh.
- Sumber dan lisensi tercantum di setiap file data.
- Aset yang dirujuk `index.html` dan precache `sw.js` benar-benar ada.
- Font LPMQ dan Noto Naskh tersedia dan terhubung ke CSS.

## Deploy

Push ke `main` memicu `.github/workflows/deploy.yml`: menjalankan test dan
verifikasi, menyalin artefak ke `_site`, lalu menerbitkan ke GitHub Pages.

Jika halaman masih menampilkan versi lama setelah deploy, tutup lalu buka ulang
tab (service worker memakai cache versi baru). Versi cache ada di `sw.js`
(`CACHE_NAME`).

## Catatan pemeliharaan

- Menambah atau mengubah aset shell wajib memperbarui
  `PRECACHE_ASSETS` dan menaikkan `CACHE_NAME`.
- Menambah data baru harus memperbarui `TOTAL_SURAH`, `TOTAL_AYAT`, dan
  `DATA_FILES` di `scripts/verify-data.mjs`; untuk surah Jelajah perbarui
  `data/katalog.json` dan jalankan `npm test` serta `npm run verify`.
- `data/full/` sengaja tidak masuk `PRECACHE_ASSETS`: mengunduh seluruh 30 Juz
  di awal akan membuat kunjungan pertama berat. Service worker menyimpannya
  cache-first saat surah pertama kali dibuka.
- Kompresi gambar/font: font TTF LPMQ (~204 KB) dan Noto (~178 KB) sengaja
  di-host lokal agar aplikasi tetap offline dan tidak memanggil Google Fonts.
- Warna tajwid memakai `--tj-*` di `style.css`; legenda dirender dari
  `TAJWEED_RULES` di `tajwid.js` agar label dan warna tidak terduplikasi.
- Pewarnaan memakai **CSS Custom Highlight API** (`clippedRuns` + Range).
  Jangan kembali memecah teks Arab dengan `span` di tengah kata: sambungan
  huruf dan posisi harakat akan rusak. Browser lama memakai fallback satu warna
  per potongan.
- Rentang anotasi sudah dibulatkan ke huruf utuh (huruf + harakatnya) saat data
  dibuat; jangan memotong kembali ke tengah harakat.

## Kredit

- Teks & terjemahan: Kementerian Agama Republik Indonesia.
- Anotasi tajwid: [Kode Pintar](https://github.com/kodepandai/colorful-quran) (MIT).
- Font Mushaf: LPMQ Kemenag. Font alternatif: Google Noto (SIL OFL).
- QuranEnc.com untuk distribusi terjemahan Kemenag.
