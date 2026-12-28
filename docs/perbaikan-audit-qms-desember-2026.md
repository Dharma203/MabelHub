# Perbaikan Hasil Audit Portal QMS (21 Desember 2026)

Dokumen ini merangkum temuan audit dan simulasi alur QMS (buat quotation sampai approval Leader Specialist), mana yang sudah diperbaiki, dan mana yang belum.
Simulasi memakai route asli dengan DB palsu (`createFakeDb`); tidak ada DB asli atau email yang tersentuh, dan pembuatan SPH tidak disimulasikan.

## Sudah diperbaiki

### 1. SPH bisa dirilis sebelum ada barang yang selesai
- **Masalah:** Leader bisa mengirim status akhir `RILIS SPH` pada request yang barangnya belum dikerjakan sama sekali. Server menjawab 200 dan `sphReleasedAt` terisi, sehingga grafik SPH per bulan ikut salah.
- **Perbaikan:** `approval/route.ts`. `RILIS SPH` dan `PARTIAL SPH` ditolak dengan 409 ("Belum ada barang berstatus Done, SPH belum bisa dirilis") bila tidak ada satu pun barang berstatus Done.
- **Yang sengaja tidak diubah:** Leader tetap boleh merilis tanpa menunggu semua barang Done (sesuai aturan lama dan test yang sudah ada). Syaratnya hanya minimal satu barang Done. Usulan sales (SPH Mandiri) tidak kena aturan ini karena tidak punya barang request.
- **Test:** `test/approval-edit.api.test.ts`, kasus baru "RILIS SPH ditolak 409 selama belum ada barang Done".

### 3. ADMIN menghapus status akhir milik Leader
- **Masalah:** Saat ADMIN menyimpan admin-response, `statusAkhir` ditulis ulang dari input dan dikosongkan bila status request belum Done. `RILIS SPH` dari Leader hilang diam-diam karena dua alur memakai satu kolom.
- **Perbaikan:** `admin-response/route.ts`. Bila input kosong dan status akhir yang tersimpan adalah salah satu status Leader (`QMS_FINAL_STATUSES`), nilai itu dipertahankan. Status milik Admin (Rilis Kontrak, Terbit BAST, dan seterusnya) tetap bisa menggantinya.
- **Test:** `test/admin-response.api.test.ts` (dua kasus).

### 4. Specialist menimpa penilaian Leader (`statusApprovalItem`)
- **Masalah:** Admin-response mengganti item utuh dari data klien. Specialist yang menyimpan dari formulir lama menghapus atau mengubah `statusApprovalItem` yang sudah diisi Leader, dan klien bisa menyuntik nilainya sendiri.
- **Perbaikan:** `admin-response/route.ts`. `statusApprovalItem` selalu diambil dari data yang tersimpan, bukan dari klien. Bila belum ada, field dari klien dibuang.
- **Test:** `test/admin-response.api.test.ts` (satu kasus).

## Belum diperbaiki

Dari simulasi alur:

| No | Temuan | Alasan belum |
|---|---|---|
| 2 | Specialist masih bisa mengubah harga setelah SPH dirilis | Belum diminta. Perlu keputusan aturan: kunci penuh, atau hanya Leader yang boleh membuka kembali |
| 5 | Specialist bisa mengubah `qty` dan `paguPerItem` dari Sales | Belum diminta. Perlu whitelist field admin di `admin-response` |
| 6 | Sales masih bisa merevisi (PUT) setelah admin mengambil request | Belum diminta. Perlu syarat `takenByAdminId: null` pada filter update |
| 7 | POST request tidak memvalidasi item dan tidak membersihkan field admin yang disuntik | Belum diminta. Perlu `validateProductFields`, `isValidStatusRing`, dan pembersihan field |
| 8 | Tanggal rilis SPH berpindah bulan bila status diulang (mis. REVISI lalu RILIS SPH) | Belum diminta. Perlu keputusan: simpan tanggal rilis pertama atau catat tiap rilis |
| 9 | Belum ada test alur lengkap buat, ambil, kerjakan, setujui | Baru ada test per route |

Dari audit sebelumnya (tidak disentuh):

- File di `public/uploads/*` terbuka tanpa login (middleware).
- User nonaktif atau berganti role tetap bisa memakai token sampai 7 hari.
- Login tanpa batas percobaan dan pesan error membocorkan nama user.
- Update item membaca lalu menulis seluruh array, bisa saling menimpa saat dua orang menyimpan bersamaan.
- Dashboard memuat maksimal 500 baris, angka diam-diam kurang setelah itu.
- Penerima tugas (`assignedToUserId`) tidak divalidasi untuk `ADMIN_SPECIALIST` dan `ADMIN_SALES`.
- Nomor request terbakar bila validasi foto gagal, notifikasi POST ditunggu sebelum respons, dan `any` serta helper ganda di route request.

## Keterbatasan perbaikan ini

- Perbaikan 4 hanya melindungi `statusApprovalItem`. Bidang bersama (harga tayang, vendor, catatan) tetap bisa tertimpa bila Specialist menyimpan dari data usang, karena belum ada penguncian versi.
- Perbaikan 3 membuat ADMIN tidak bisa mengosongkan status Leader lewat admin-response. Untuk membatalkan rilis, Leader mengubah status akhir di halaman approval.
- Belum diuji di browser atau dengan DB asli.
