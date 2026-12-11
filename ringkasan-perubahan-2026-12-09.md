# Ringkasan Perubahan MabelHub — 9 Desember 2026

Dokumen ini merangkum fitur dan perubahan project yang dikerjakan hari ini, beserta hasil pemeriksaan sebelum rilis.

## Fitur dan perubahan

### Kategori spesialis dan PIC

- Daftar kategori spesialis diperbarui menjadi tujuh grup: `MEUBELAIR`, tiga subgrup Elektronik, `MAIN_PRODUCT`, `LAINNYA_MAIN_PRODUCT`, dan `OTHER_PRODUCTS`.
- Grup Elektronik lama dipecah menjadi `ELEKTRONIK_HOME_USE` (23), `ELEKTRONIK_OFFICE` (18), dan `ELEKTRONIK_INSTALASI` (11).
- Setiap subgrup Elektronik memakai akun Admin Specialist terpisah. PIC utama harus cocok dengan grup; PIC backup dapat berasal dari subgrup Elektronik lain.
- Script migrasi, assignment PIC, seed, serta pemeriksaan drift disiapkan/diperbarui. Pemeriksaan database read-only menemukan 106 baris cocok dengan seed.

### E-Procurement

- Subkategori produk mengikuti kategori yang dipilih.
- Section Requestor memakai alur KLPD → Institusi Kerja → Satuan Kerja. Untuk KLPD Swasta, Pemohon (Entity) mencari nama entitas dari sumber saran perusahaan; field Status Ring tetap otomatis `RING 4`.
- Foto produk per merek sekarang disimpan sebagai file di `public/uploads/e-procurement`. MongoDB menyimpan path `/api/uploads/e-procurement/...`, bukan Base64 untuk upload baru.
- Route khusus menyajikan file saat runtime. Form dan detail rekap menampilkan preview serta tautan untuk membuka foto di tab baru. Data Base64 lama tetap dapat ditampilkan dan dikonversi saat request direvisi.
- Tata letak form Requestor dan produk dirapikan.

### Katalog Produk

- Form katalog diselaraskan dengan kategori spesialis dan struktur spesifikasi produk yang diperbarui.
- Validasi spesifikasi katalog diperbarui agar mengikuti kategori produk.

### Data Fee dan ekspor Data Project

- Halaman Data Fee ditambahkan untuk mengatur target fee persentase/nominal, mencatat pencairan, mengedit atau menghapus pencatatan, dan melihat riwayat serta audit.
- API kontrak menyimpan target fee, item pencairan, dan audit perubahan.
- Ekspor Data Project menambahkan kolom dinamis untuk termin pembayaran, rincian termin, dan riwayat perubahan termin.

## Hasil pemeriksaan

- **Build produksi:** berhasil. Next.js memberi beberapa peringatan; konfigurasi project melewati pemeriksaan tipe saat build.
- **TypeScript:** pemeriksaan terpisah gagal pada named export `SelectInput` di `src/app/validasi-sales/page.tsx`.
- **Jest penuh:** 46 dari 57 suite lulus; 705 dari 757 tes lulus. Sebanyak 11 suite/52 tes gagal pada area lain, termasuk Plan Activity, tracking, form B2B/B2G, dan DateInput. Tes export Data Project yang awalnya memakai ekspektasi kolom lama sudah diperbarui dan lulus.
- **Tes fitur terkait:** tes E-Procurement, penyimpanan/penyajian foto, katalog, kontrak, dan ekspor lulus.
- **Lint penuh:** gagal dengan 19 error pada file existing, termasuk impor `require`, akses ref React, dan komentar `@ts-ignore`.
- **Drift kategori:** `OK: 106 baris file cocok dengan DB MabelHub`. Script migrasi/assignment tidak dijalankan ulang saat pemeriksaan karena dapat mengubah database.

## Status rilis

Build berhasil, tetapi hasil Jest, lint, dan TypeScript masih memiliki kegagalan. Tinjau dan bereskan blocker tersebut sebelum push ke production.
