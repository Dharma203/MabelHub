# Roadmap Eksekusi MabelHub

**Periode:** Desember 2026–Mei 2027  
**Snapshot status:** 7 Desember 2026  
**Tujuan:** panduan urutan pekerjaan, prasyarat, dan kriteria kelulusan untuk membangun alur CRM → SPH → Procurement → Project Costing → After-Sales.

> **Catatan status:** status repository di bawah berdasarkan pemeriksaan source code. Status database MongoDB tidak dapat diverifikasi dari source saja. Pengguna mengonfirmasi category mapping dan penetapan ID PIC utama/backup sudah dikerjakan; verifikasi staging tetap menjadi gate sebelum implementasi SPH.

## Ringkasan roadmap

| Bulan | Fase dan gate | Fokus | Kriteria lolos |
|---|---|---|---|
| **Desember 2026** | Foundation & Freeze — **29 Des** | Isolasi database, RBAC, mapping kategori/PIC, skema dan kontrak API, keputusan operasional | Skema, role, kategori, SLA, API, dan keputusan manajemen disahkan; staging teruji tanpa menyentuh production |
| **Januari 2027** | Core Build — **29 Jan** | CRM → SPH, validasi Admin Sales, auto-split specialist, supplier/HPP, PDF, approval Leader, versioning | Integrasi multi-kategori, pembatasan akses, revisi v1→v2, dan PDF resmi lulus |
| **Februari 2027** | Hilir Build & Pilot — **26 Feb** | Dual workstream, Deal → PR → PO → Delivery → GR, integrasi kontrak/dokumentasi, UAT | Pilot 2 minggu lintas peran, 0 blocker, selisih margin/insentif Rp 0 |
| **Maret 2027** | Go Live — **15 Mar** | CRM, SPH, Admin Project dan procurement tracking di production; arsip e-procurement lama | Semua SPH baru lewat sistem; SLA dan usage log dipantau |
| **April 2027** | Profit & Dashboard — **30 Apr** | Costing, incentive engine, dashboard eksekutif, after-sales dan garansi | Rekonsiliasi Finance cocok; dashboard dan warranty memakai data aktual |
| **Mei 2027** | Audit & Scale Readiness — **31 Mei** | Audit akses, audit trail, performa, automated tests, dokumentasi dan evaluasi | 0 defect operasional terbuka, KPI tercapai, sistem siap steady-state dan scale-up |

## Status fondasi yang sudah diketahui

### Sudah ada di source code

- Role baru dan empat grup spesialis didefinisikan di `src/lib/roles.ts`.
- Form pengelolaan user mendukung `specialistCategories` untuk `ADMIN_SPECIALIST`.
- API `category_mappings` tersedia; PIC divalidasi sebagai Admin Specialist aktif yang memegang grup terkait.
- Script seed, assignment PIC, dan pemeriksaan drift tersedia di `scripts/`.
- Pengguna mengonfirmasi data kategori dan ID PIC utama/backup sudah dipasang di MongoDB.
- Akun role legacy `ADMIN` dipertahankan; jangan migrasikan atau mengubahnya tanpa keputusan eksplisit.

### Belum selesai atau perlu diverifikasi sebelum menjadi gate

- Hubungkan mapping yang ada ke alur SPH. `findMapping()` tersedia, tetapi belum ditemukan pemanggil maupun alur `sph_requests`, `sph_tasks`, `sph_versions`, atau tombol Buat SPH.
- Menu role baru masih kosong di `src/lib/menu.ts`; middleware membatasi API role baru sampai modul diizinkan.
- Beberapa guard/komponen membandingkan `ADMIN SALES`, sedangkan role kanonis adalah `ADMIN_SALES`. Rapikan secara konsisten tanpa mengubah akun legacy `ADMIN`.
- Verifikasi di staging bahwa seluruh kategori katalog terpetakan, PIC aktif dan sesuai grup, serta database staging terpisah dari production.
- Keputusan bisnis dalam roadmap (SLA, PIC backup, kewenangan diskon/margin, pajak, formula incentive, KPI) harus disahkan oleh pemilik keputusan sebelum dikunci di kode.

## Langkah berikutnya: Desember 2026 — Foundation & Freeze

1. **Verifikasi staging dan mapping (read-only terlebih dahulu).**
   - Pastikan `MONGODB_URI`/`MONGODB_DB` mengarah ke staging sebelum menjalankan script.
   - Jalankan pemeriksaan drift terhadap katalog dan mapping; cocokkan kategori yang hilang, duplikat, atau berbeda grup.
   - Pastikan tiap mapping aktif memiliki PIC sesuai keputusan operasional dan user tersebut aktif serta anggota grup yang tepat.
   - Uji bahwa perubahan/seed di staging tidak memengaruhi production.
2. **Tutup matriks RBAC.**
   - Sahkan 9 role target, izin halaman/API per role, dan siapa yang boleh membuat, membaca, mengubah, menyetujui, atau menolak tiap objek.
   - Pertahankan akun `ADMIN` lama; dokumentasikan bahwa itu role legacy, bukan salah satu role baru.
   - Samakan pemeriksaan kode dengan nilai kanonis `ADMIN_SALES`; jangan menyamakan atau memigrasikan role legacy tanpa persetujuan.
3. **Seragamkan fondasi database.**
   - Audit seluruh route dan pastikan memakai `getDbName()`.
   - Tetapkan konfigurasi staging/production yang terpisah dan prosedur backup/restore sebelum cutover.
4. **Sahkan skema dan kontrak API.**
   - Bekukan bentuk dokumen, status, relasi, validasi, dan indeks untuk `category_mappings`, `suppliers`, `sph_requests`, `sph_tasks`, `sph_versions`, `purchase_requisitions`, `purchase_orders`, `goods_receivings`, `project_costing`, dan `warranty_records`.
   - Jangan mengubah `eproc_requests` lama; rencanakan arsip/read-only sebagai pekerjaan cutover tersendiri.
5. **Sahkan aturan bisnis.**
   - Tetapkan kategori → grup, PIC utama/backup, jam kerja SLA, eskalasi, batas diskon/margin, aturan partial release, pajak, formula costing/incentive, serta pihak yang menyetujui pembayaran.
   - Catat keputusan dan pemilik persetujuan; keputusan yang belum disetujui tidak dijadikan asumsi permanen dalam implementasi.

**Gate 29 Desember:** konfigurasi staging terbukti terisolasi, mapping/PIC tervalidasi, matriks role dan kontrak skema/API disetujui, serta keputusan bisnis kritis terdokumentasi.

## Januari 2027 — Core Build: CRM → SPH

1. **Integrasi CRM.** Tambahkan Buat SPH dari `/rekapitulasi-visit`, `/database-prospek`, `/tracking-b2g`, dan `/tracking-b2b`, membawa `klpd`, `institusi`, `satuan_kerja`, `visitId`, dan `salespersonId`. Terapkan Lost Reason saat penawaran ditandai kalah.
2. **Request dan validasi.** Bangun form SPH dengan auto-fill dari katalog. Admin Sales dapat menyetujui validasi atau mengembalikan request dengan catatan kekurangan.
3. **Auto-split dan workspace.** Saat validasi disetujui, gunakan mapping kategori yang sudah ada untuk membentuk task per grup. Tetapkan PIC/backup dan `slaDeadline`; batasi baca/tulis pada backend sehingga specialist hanya dapat mengakses item yang menjadi kewenangannya.
4. **Supplier dan HPP.** Hubungkan katalog dengan master supplier, `supplierCost`, stok, dan dokumen pendukung.
5. **PDF dan approval.** Setelah semua task memenuhi aturan Full Package Standard, hasilkan satu PDF SPH resmi dengan template, rincian pajak, watermark versi, dan lampiran yang disepakati.
6. **Version control.** Sediakan dashboard Leader dengan delapan parameter wajib dan aksi approve, revision, reject, serta partial release bila disetujui. Revisi hanya kembali ke PIC terkait dan tercatat pada `sph_versions`.
7. **RBAC end-to-end.** Lengkapi middleware, menu, API guards, dan pemeriksaan kepemilikan kategori untuk role yang terlibat. Menyembunyikan menu saja bukan kontrol akses.

**Gate 29 Januari:** tes integrasi multi-kategori lulus; akses lintas kategori ditolak di backend; revisi v1→v2 tercatat dan hanya kembali ke PIC terkait; PDF lolos uji render.

## Februari 2027 — Hilir Build & Pilot

1. Saat `SPH_RELEASED`, buka dua workstream: Admin Sales menangani pengiriman PDF dan negosiasi; Admin Procurement memantau pipeline dan persiapan kontrak.
2. Saat Deal Confirm terverifikasi, alirkan data ke `/kontrak`; Admin Procurement membuat PR, PR disetujui, lalu Purchasing menerbitkan PO ke supplier.
3. Catat progres pengiriman, pemeriksaan barang, dan GR Confirm. Tampilkan status GR read-only bagi Admin Sales dan hubungkan ke `/dokumentasi-project` untuk BAST/SP2D sesuai kontrak API.
4. Jalankan shadow-run 2 minggu di staging lintas peran. Skenario minimum: empat kategori paralel, SLA terlewati, revisi parsial, akses lintas kategori, PR/PO/GR, serta kegagalan dan pemulihan alur.
5. Simulasikan minimal 10 proyek historis untuk margin dan incentive pool. Finance memvalidasi perhitungan dan menyetujui aturan pembulatan/biaya.

**Gate 26 Februari:** tidak ada blocker; selisih perhitungan margin/insentif Rp 0; alur PR sampai GR diterima pengguna pilot.

## Maret 2027 — Go Live

1. Selesaikan persetujuan cutover, backup, rencana rollback, daftar pengguna, pelatihan per role, dan rekonsiliasi data awal.
2. Aktifkan CRM, SPH, Admin Project, dan procurement tracking di production setelah pilot sign-off.
3. Ubah akses `/e-procurement` lama menjadi arsip/read-only sesuai kebijakan retensi; jangan menghapus data lama.
4. Aktifkan eskalasi SLA, audit/usage log, dukungan operasional, dan pantauan harian.
5. Lakukan cutover bertahap dan hentikan jalur manual hanya setelah alur baru stabil serta pemilik proses memberi persetujuan.

**Gate 15 Maret:** SPH baru diproses lewat sistem; tidak ada kehilangan data; jalur rollback dan monitoring teruji.

## April 2027 — Profitability, Dashboard & After-Sales

1. Implementasikan `project_costing`: nilai kontrak dikurangi PO supplier serta biaya instalasi, logistik, dan operasional yang disetujui.
2. Hitung Project Contribution dan Incentive Pool dengan formula yang telah disahkan; catat approval pembayaran dan jejak perubahan.
3. Bangun dashboard empat area: Sales/CRM pipeline, Admin Project/SLA, Procurement/Fulfillment, dan Profitability/Incentive Ledger.
4. Bangun `warranty_records` dari GR/BAST dengan aturan nomor seri dan masa garansi dari supplier; tambahkan tiket teknis dan jadwal maintenance.
5. Rekonsiliasi revenue, direct cost, margin, dan incentive pool dengan Finance menggunakan transaksi aktual.

**Gate 30 April:** angka dashboard cocok dengan rekonsiliasi Finance; record garansi terbentuk untuk unit yang memenuhi syarat; pengecualian data tercatat dan dapat ditindaklanjuti.

## Mei 2027 — Audit, Stabilisasi & Scale Readiness

1. Audit hak akses per role dan uji akses negatif; periksa audit trail SPH/version, approval, PR/PO, GR, costing, dan pembayaran.
2. Profiling query dan indeks MongoDB menggunakan data representatif 100k+ KLPD/instansi; ukur latency dashboard dan pencarian, lalu optimalkan berdasarkan hasil.
3. Pastikan unit/API dan E2E test berjalan di GitHub Actions pada setiap rilis; dokumentasikan hasil dan prosedur pemulihan.
4. Tutup defect operasional dan technical debt yang menghambat stabilitas; serahkan runbook, skema, kontrak API, dan panduan operasi.
5. Evaluasi KPI, pilot Lampung, dan rencana scale-up Semester II bersama management.

**Gate 31 Mei:** tidak ada defect operasional terbuka; performa memenuhi target yang disepakati; Finance dan pemilik proses menandatangani hasil; dokumentasi dan ownership operasional diserahterimakan.

## Urutan eksekusi praktis dari sekarang

1. **Jangan ulangi input mapping/PIC.** Verifikasi hasil yang sudah ada di staging dengan pemeriksaan read-only.
2. **Tutup gate Desember**: isolasi DB, konsistensi role, kontrak data/API, dan keputusan bisnis.
3. **Mulai vertikal SPH terkecil**: request → validasi Admin Sales → mapping kategori → task specialist. Uji satu kategori dahulu, lalu multi-kategori.
4. **Tambahkan kontrol akses backend bersamaan dengan setiap endpoint**, bukan setelah UI selesai.
5. **Lanjutkan PDF dan approval/versioning**, lalu baru buka workstream procurement setelah `SPH_RELEASED` stabil.
6. **Jalankan pilot staging sebelum cutover.** Jangan mengarahkan script seed atau tes tulis ke production.
7. **Go live bertahap dengan rollback**, kemudian implementasikan costing/dashboard/after-sales berdasarkan data operasional nyata.
8. **Audit dan serah terima** setelah sistem stabil; optimasi performa berdasarkan pengukuran, bukan perkiraan.

## Risiko dan keputusan yang perlu dijaga

- **Akses database:** jangan menampilkan URI, kredensial, data personal, atau hasil query sensitif dalam log/dokumen. Konfirmasi target database sebelum operasi tulis.
- **Role dan kompatibilitas:** pertahankan `ADMIN` legacy; jangan mengubah data user massal tanpa persetujuan dan rencana rollback.
- **PIC kosong/nonaktif:** aturan apakah PIC wajib ditentukan sebelum auto-split; jika wajib, hentikan pembuatan task dan tampilkan error yang dapat ditindaklanjuti.
- **Batas modul:** jangan mengarsipkan atau mengubah e-procurement lama sebelum cutover disetujui dan data telah direkonsiliasi.
- **Perhitungan finansial:** formula, pajak, pembulatan, dan insentif harus disetujui Finance/management dan dites menggunakan transaksi historis.
- **Kriteria performa:** tetapkan lingkungan dan metode ukur sebelum menjadikan target 500 ms sebagai gate.
