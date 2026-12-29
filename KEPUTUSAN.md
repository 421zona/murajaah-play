# Keputusan dan pelajaran — Murajaah-play

Terbaru di atas. Satu baris satu keputusan user, bertanggal dan menyebut
sumbernya: buku keputusan LBP (`LBP_Claude_Queue/_memory/MEMORY.md`), sheet
`Masukan Aplikasi` nomor MP-xx, atau pesan Duet nomor xxxx. Kalau ada yang
berbeda, keputusan user yang paling baru menang. Jangan menulis kunci, token,
email, atau data pribadi di berkas ini.

## Keputusan
| Tanggal | Keputusan | Sumber |
| --- | --- | --- |
| 28 Des 2026 | Sebelum rilis Threads 10.00: "lakukan final test untuk MP ya. ... Pastikan lulus uji coba dan ready to use." | pesan Duet 0042 |
| 28 Des 2026 | Perbaikan bug lewat "Kirim perbaikan bug", dipasang di versi uji dulu. | pesan Duet 0051 |
| 27 Des 2026 | Setiap tugas aplikasi berakhir dengan preview yang bisa dilihat user di HP: "jadikan sampai dititik dimana aku bs lihat preview dan tinggal memutuskan ada revisi atau tidak." | pesan Duet 0016 |
| 27 Des 2026 | Aplikasi dinilai dan kekurangannya diperbaiki: "nilai saja aplikasinya, mana yang masih kurang dan harus diperbaiki." | pesan Duet 0015, 0018–0020 |
| 27 Des 2026 | Sebelum promo: "Pastikan aplikasi ready to use!" | pesan Duet 0026, 0037 |
| 27 Des 2026 | Patokan ukur tampilan di preview: tombol/tautan minimal 44 px, teks tampil minimal 12 px. | pesan Duet 0016 (alat potret: `targetKecil` < 44 px, `teksMini` < 12 px) |
| 27 Des 2026 | Setelah user menulis "push sekarang" dan Actions hijau: jalankan `uji_pengguna.mjs` mode tayang dengan commit yang dirilis, lalu laporkan baris HASIL dan semua GAGAL di grup Report Status. | MEMORY.md — "Cara kerja rilis murajaah-play (27 Des 2026)"; pesan Duet 0033 |
| 27 Des 2026 | "Setuju keduanya": satu dokumen prinsip pendek untuk Murajaah-play setelah promo 28 Des lewat. | pesan Duet 0070 |
| 26 Des 2026 | Rilis ke `main` hanya setelah user sendiri menulis "push sekarang" di Telegram; catatan di buku keputusan bukan izin. | MEMORY.md — "Buku keputusan bersama (26 Des 2026)" |
| 26 Des 2026 | Untuk pesan development, push ke branch `uji` boleh tanpa menunggu user (tanpa force, tanpa hapus branch, tanpa ubah Actions/pengaturan repo). | MEMORY.md — "Amandemen §10 — 26 Des 2026" |
| 26 Des 2026 | Fitur atas permintaan user: tombol unduh berfungsi (MP-21), halaman changelog (MP-22), kirim masukan dari aplikasi (MP-23), bagikan aplikasi (MP-24). | sheet Masukan MP-21–MP-24 (Nama Ari, 26 Des 2026) |
| 25 Des 2026 | Tanya "Untuk siapa?" di awal dengan tiga pilihan: Anak 5–7 tahun, Anak 8 tahun ke atas, dan Dewasa; bisa diubah di Pengaturan. | sheet Masukan MP-11 (25 Des 2026) |
| 25 Des 2026 | MP-15 ditolak: aplikasi tidak menilai bacaan lewat suara. Batas produk yang tercatat: tanpa akun, tanpa iklan, tanpa penilaian benar-salah bacaan otomatis. | sheet Masukan MP-15 (25 Des 2026, status Ditolak) + sheet tab Aplikasi (kolom Tidak dikerjakan; baris itu tanpa tanggal) |

## Pelajaran
| Galat | Kali | Pagar |
| --- | --- | --- |

## Cara mundur
- Caranya: GitHub, tab Actions, buka rilis terakhir yang baik, tekan "Re-run all jobs".
- Terakhir dicoba: belum tercatat.
