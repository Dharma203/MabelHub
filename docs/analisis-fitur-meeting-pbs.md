# Analisis Fitur dari Meeting PBS

**Sumber:** [`transkrip-meeting-pbs.md`](./transkrip-meeting-pbs.md) (transkripsi otomatis, 30 menit).
**Tanggal analisis:** 24 Desember 2026.

> **Batasan.** Transkrip otomatis berkualitas rendah (lihat catatan keterbacaan di file transkrip). Bagian "Temuan" memakai kutipan yang cukup jelas. Semua angka bertanda ⚠ harus dikonfirmasi ke peserta rapat atau Finance sebelum dikunci di kode. Kolom "Kondisi saat ini" berasal dari pembacaan cepat kode (`fee-margin.ts`, `mpms/costing`, `menu.ts`, `data-fee`, `data-project`); verifikasi lebih dalam diperlukan sebelum estimasi pengerjaan.

## 1. Inti pembahasan

Rapat membahas **cara menghitung harga, margin, fee user, dan insentif sales dengan arah hitung mundur dari nilai kontrak/pagu**, lalu menyamakannya dengan hitungan baku yang selama ini dipakai Admin, supaya bisa dipindah ke sistem (disebut "copy paste biar datanya sinkron"). Di akhir dibahas alur dokumen dari kontrak sampai pencairan dana.

### 1.1 Contoh hitungan yang dipakai di rapat

| Langkah | Nilai | Keterangan (dari transkrip) |
|---|---|---|
| Harga tayang / SPH ke user | Rp 120 juta | SPH berdasarkan harga tayang; sudah total dan sudah termasuk ongkir (±02:00–02:55) |
| Pagu user | Rp 98 juta | Negosiasi harus berakhir ≤ pagu; pagu tidak bisa dinaikkan (±03:10) |
| Nilai kontrak (deal) | Rp 98 juta | Sudah termasuk PPN dan PPh (±03:44, 07:25) |
| Dasar hitung biaya | 98 ÷ 1,11 × 0,985 | PPN 11% dan PPh ±1,5% dikurangi dulu. Hasil ±Rp 86,9 juta; di rapat terbaca "±87 juta" (±07:50–09:07, 17:31–18:14) ⚠ |
| Dikurangi dari dasar itu | insentif, fee user, instalasi, ongkir, modal barang | Urutan penjelasan di ±09:07 |
| Sisa | margin kantor | Standar kantor ±15% ⚠ (±18:26–21:30) |

### 1.2 Aturan bisnis yang disebut

| # | Aturan | Kutipan / lokasi | Kepastian |
|---|---|---|---|
| A1 | Harga SPH dasarnya harga tayang; negosiasi berakhir di bawah/dekat pagu; pagu tidak bisa diubah | 02:45–03:44 | Tinggi |
| A2 | Perhitungan **per paket (total)**, bukan per item. Item campur (umum + main product) dijumlah dulu lalu dihitung persentase totalnya. Boleh juga dipisah per item lalu dikalkulasi ke total | 06:00–06:49 | Tinggi |
| A3 | Margin barang umum (rumah tangga, elektronik, IT, laptop, komputer, retail) rata-rata ±10%, **maksimal 10%**, bisa turun ke ±5% (mis. printer) | 04:38–05:40 | Sedang |
| A4 | Margin main product bervariasi, rentang disebut 10–30% (sempat "15–30") | 04:42–04:54 | Sedang ⚠ |
| A5 | Insentif sales non-main product **1% flat khusus B2G**, dihitung dari nilai terima (kontrak setelah PPN/PPh) | 06:53–07:38 | Sedang ⚠ |
| A6 | Ada insentif turunan untuk Leader ±0,25% dan beberapa persentase lain (0,45 / 0,15 / 1%) yang terbaca samar | 12:35–15:07 | **Rendah ⚠** |
| A7 | Fee user/dinas tidak bisa dipatok; ada "leveling" dengan batas atas 30%, bawah ±1%; bisa 2,5% atau 5% bila margin kantor kecil | 09:25–10:17 | Sedang ⚠ |
| A8 | Margin kantor standar ±15%, tapi bisa ditekan (mis. 9–11%, bahkan minus) untuk proyek strategis/repeat order; bisa lebih besar bila modal rendah. Subsidi silang antar proyek | 20:06–22:04 | Sedang |
| A9 | Fee user tetap 10% walau margin modal barang >10% | 22:01–22:04 | Rendah ⚠ |
| A10 | Ongkir umumnya sudah masuk harga barang; dulu SPH punya 2 paket (dengan/tanpa ongkir). Instalasi hanya untuk pekerjaan tertentu (mis. CCTV/elektronik), tidak semua proyek | 02:23–02:41, 18:52–19:21 | Tinggi |
| A11 | Persentase per kategori diperlukan; nilainya mengikuti pola admin project | 05:44–06:00 | Tinggi |
| A12 | B2B: ada price list, harga = SRP × harga partner (persentase), **tanpa negosiasi**. B2G: harga acuan (SSH) beda tiap kota (contoh HPE Bandung 20 jt vs Cimahi 15–18 jt) | 25:05–26:05 | Tinggi |
| A13 | Hitungan baku admin dipindah ke sistem apa adanya; Finance dikonfirmasi belakangan ("bikin dulu, nanti ke Finance") | 22:45–24:08 | Tinggi |
| A14 | Alur dokumen: kebutuhan user → SPH → negosiasi → kontrak → pengiriman (surat jalan upload) → BAST → invoice → legalisasi → SPM dari dinas (BKAD/keuangan) → pencairan | 24:25–29:00 | Tinggi |

### 1.3 Pertanyaan yang belum terjawab (perlu keputusan)

1. PPh yang dipakai: 0,985 berarti PPh 1,5% (PPh 22). Apakah selalu 1,5%, atau bervariasi per jenis pembeli/barang? ⚠
2. Rumus final yang disetujui: hasil hitung mundur ±Rp 86,9 juta (rapat sempat membaca 86,6–86,9). Rumus harus dikonfirmasi tertulis ke Finance. ⚠
3. Margin ±15% itu dihitung dari apa: dasar setelah PPN/PPh, atau dari harga jual? ⚠
4. Daftar persentase fee user dan insentif per kategori (A4–A9): siapa pemilik datanya, siapa yang boleh mengubah?
5. Insentif B2B apakah ada, dan berapa? Rapat hanya menyebut B2G.
6. Siapa yang menyetujui margin di bawah standar kantor (bahkan minus)?

## 2. Kondisi saat ini (ringkas dari kode)

| Area | Yang sudah ada | Selisih dengan rapat |
|---|---|---|
| `src/lib/fee-margin.ts` | `computeFeeMargin`: HPP, margin% di atas HPP, opsi harga jual termasuk PPN 11%, fee dinas%, fee sales%, ongkir; laba = harga jual − HPP − fee | **Arah hitung maju** (HPP → harga jual). Rapat memakai **hitung mundur** (deal/pagu → ÷1,11 × (1−PPh) → kurangi biaya → sisa margin). Tidak ada PPh, insentif Leader, instalasi, atau pagu |
| QMS Leader approval (`qms-approval-detail.tsx`) | Input fee/margin saat approval (commit terbaru) | Belum ada validasi batas margin per kategori |
| PMS/Procurement `mpms/costing` | Tabel: nilai jual, deal price, biaya lain (kirim, instalasi, operasional), margin, margin %, indikator minimum margin (`config.minMarginPct`) | Margin min tunggal, belum per kategori/segmen; belum ada insentif/fee terstruktur |
| PMS `mpms/deal`, `kontrak`, `pr`, `surat` | Deal & negosiasi, kontrak & perubahan harga, PR, surat RFQ/PO | Belum ada rantai pengiriman → BAST → invoice → SPM → pencairan |
| MabelHub `data-fee`, `data-project`, `kontrak`, `dokumentasi-project` | Data fee, data project (catatan pajak PPN/PPh), kontrak, dokumentasi | Fee dikelola manual; belum ditautkan ke rumus otomatis |
| Segmen B2B/B2G | Mapping segmen sales ada | Aturan harga B2B (SRP × persentase partner) vs B2G (SSH per kota, negosiasi) belum terlihat di kode |

## 3. Fitur yang perlu dibuat atau disesuaikan

Prioritas: **P1** = fondasi (blok fitur lain), **P2** = inti kebutuhan rapat, **P3** = lanjutan.

### 3.1 Fondasi (lintas portal)

| ID | Pekerjaan | Jenis | Prio | Catatan |
|---|---|---|---|---|
| F1 | **Mesin hitung mundur** `src/lib/deal-costing.ts`: input nilai kontrak, flag termasuk PPN/PPh, tarif PPN, tarif PPh, daftar biaya (modal, ongkir, instalasi, fee user, insentif sales, insentif Leader) → keluaran dasar bersih, margin kantor (Rp, %), status di bawah standar. Fungsi murni + test jest | **Baru** | P1 | Satu sumber hitung untuk semua portal. `computeFeeMargin` dipertahankan untuk alur SPH (hitung maju); keduanya berbagi konstanta pajak |
| F2 | **Konfigurasi tarif & aturan margin** (koleksi `margin_rules`): per kategori + segmen (B2G/B2B), margin min/maks/standar, tarif fee user (rentang), tarif insentif sales dan Leader, tarif pajak. Fungsi `ensureMarginRuleIndexes` | **Baru** | P1 | Menjawab A3–A9, A11. Nilai awal diisi setelah dikonfirmasi (bagian 1.3) |
| F3 | **Model per paket**: perhitungan di tingkat paket (total item), dengan opsi rincian per item yang dijumlahkan ke paket | **Sesuaikan** `fee-margin.ts` | P1 | A2 |
| F4 | **Peran & izin**: tentukan siapa yang boleh mengubah aturan margin (disarankan SUPERADMIN + Finance) dan menyetujui margin di bawah standar | **Sesuaikan** `roles.ts`, `middleware.ts`, `auth-server.ts` | P1 | A8; pertanyaan 6 |
| F5 | **Audit trail** perubahan margin/fee/insentif (siapa, kapan, nilai lama/baru) | **Baru** | P2 | Mengikuti pola `updatedAt/updated_by` |

### 3.2 Per portal

#### QMS (Quotation Management System)

| ID | Pekerjaan | Jenis | Prio |
|---|---|---|---|
| Q1 | Form fee/margin di approval Leader memakai F1: tampilkan harga tayang, margin %, nilai bersih, peringatan bila di luar rentang kategori | Sesuaikan `qms-approval-detail.tsx`, `approval-edit.ts` | P2 |
| Q2 | Preset margin per kategori saat Admin Specialist menyusun harga (barang umum maks 10%, main product rentang sendiri) | Baru | P2 |
| Q3 | SPH: opsi tampil "sudah termasuk ongkir" vs "ongkir terpisah" (dulu 2 paket) | Sesuaikan modul SPH (`src/lib/sph`, `sph-download`) | P3 |
| Q4 | Pembedaan alur B2B (harga = SRP × persentase partner, tanpa negosiasi) vs B2G (harga tayang, negosiasi) | Sesuaikan pembentuk harga | P2 |

#### Procurement (PMS/MPMS)

| ID | Pekerjaan | Jenis | Prio |
|---|---|---|---|
| P1 | **Costing & Margin** (`/mpms/costing`): ganti kolom ke hasil F1 (dasar bersih, PPN, PPh, fee user, insentif sales/Leader, instalasi, ongkir, margin kantor). Indikator minimum margin memakai aturan per kategori | Sesuaikan | P2 |
| P2 | **Deal & Negosiasi** (`/mpms/deal`): isi pagu, harga tayang, harga deal; peringatan bila deal > pagu; simulasi "bila deal X, margin kantor Y" | Sesuaikan | P2 |
| P3 | **Harga Khusus** (`/mpms/harga-khusus`) dan persetujuan Leader (`/mpms/persetujuan`) dipakai untuk margin di bawah standar/minus (A8); alasan wajib diisi | Sesuaikan | P2 |
| P4 | **Pelacakan dokumen pembayaran**: status per kontrak — Pengiriman (surat jalan) → BAST → Invoice → Legalisasi → SPM dari dinas → Cair; unggah dokumen + tanggal tiap tahap | Baru (`/mpms/pembayaran` atau tab di `/mpms/kontrak`) | P3 |
| P5 | Harga acuan B2G per kota (SSH) dan price list B2B (SRP × partner%) di Referensi Supplier & Harga | Sesuaikan `/mpms/referensi` | P3 |

#### Purchasing

| ID | Pekerjaan | Jenis | Prio |
|---|---|---|---|
| H1 | Surat RFQ & PO membaca modal/HPP dari hasil costing; PO tidak boleh melebihi modal yang disetujui tanpa persetujuan | Sesuaikan `/mpms/surat` | P3 |
| H2 | Admin Purchasing hanya melihat HPP dan batas modal, **bukan** margin/insentif (menu `PURCHASING_MENU` saat ini sudah dibatasi; pastikan API juga) | Sesuaikan middleware + proyeksi API | P2 |
| H3 | Status pengiriman (surat jalan) dari Purchasing mengisi tahap pertama P4 | Baru (integrasi) | P3 |

#### MabelHub (CRM/Admin/Finance)

| ID | Pekerjaan | Jenis | Prio |
|---|---|---|---|
| M1 | **Data Fee** (`/data-fee`): sumber otomatis dari hasil F1 (fee user, insentif sales, insentif Leader per kontrak) alih-alih input manual; tetap bisa koreksi dengan alasan | Sesuaikan | P2 |
| M2 | **Data Project** (`/data-project`): kolom nilai kontrak, dasar bersih, margin kantor, status pembayaran (P4) | Sesuaikan | P2 |
| M3 | **Halaman aturan margin** (admin F2): tabel per kategori/segmen, riwayat perubahan | Baru, menu di MANAJEMEN (`menu.ts`) + izin API di `middleware.ts` | P1 |
| M4 | **Kontrak** (`/kontrak`): simpan pagu, nilai deal, referensi ke costing; dokumentasi BAST/invoice/SPM masuk `/dokumentasi-project` | Sesuaikan | P3 |
| M5 | Laporan insentif per sales dan per Leader per periode (ekspor Excel) | Baru | P3 |
| M6 | Dashboard margin: realisasi vs standar kantor, per kategori dan segmen | Baru | P3 |

## 4. Urutan pengerjaan yang disarankan

1. **Klarifikasi (sebelum coding).** Jawab pertanyaan 1.3 bersama Finance/Admin Project; minta tabel persentase tertulis. Tanpa ini F2 hanya bisa diisi asumsi.
2. **F1 + F3 + test** (fungsi murni; uji contoh 98 juta → ±86,9 juta, kasus tanpa instalasi, paket campur, margin negatif).
3. **F2 + M3** (aturan margin yang bisa diubah, bukan hard-code) + **F4** (izin).
4. **Q1, P1, P2, P3, M1, M2** (UI memakai F1). Gunakan komponen global portal (`Panel`, `DataTable`, `Modal`, `ToneBadge`) sesuai AGENTS.md.
5. **H2** (batasi data sensitif untuk Purchasing) berjalan bersamaan dengan langkah 4.
6. **P4, H3, M4–M6** sebagai tahap lanjutan.

Gate yang sejalan dengan `docs/roadmap-mabelhub-desember-2026-mei-2027.md`: F1–F4 mengisi keputusan "formula costing/incentive, batas diskon/margin" yang di roadmap Desember masih menunggu persetujuan; P1–P3 dan M1–M2 masuk fase Core/Hilir Build; M6 masuk fase "Profit & Dashboard".

## 5. Risiko

- **Akurasi sumber:** angka insentif Leader dan fee user berasal dari audio yang bising. Jangan di-hard-code; simpan sebagai data konfigurasi (F2).
- **Dua rumus berdampingan** (hitung maju di SPH vs hitung mundur di deal) bisa memberi laba berbeda untuk proyek yang sama. Perlu aturan jelas: SPH = estimasi, deal = angka resmi.
- **Data sensitif** (margin, insentif) tidak boleh bocor ke Purchasing atau Sales lain; periksa proyeksi API, bukan hanya menu.
- **Konsistensi dengan hitungan lama:** tujuan rapat adalah hasil sistem = hasil hitung Admin. Sediakan test dengan contoh nyata dari Admin sebagai kontrak kebenaran.
