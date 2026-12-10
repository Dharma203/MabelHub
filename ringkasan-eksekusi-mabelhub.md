# Ringkasan Eksekusi Roadmap MabelHub CRM

> Dirangkum dari sesi kerja bersama Claude sebagai Tech Lead/Fullstack Dev pendamping, mulai 1 Des 2026. Developer: Rama (solo).

---

## 1. Latar Belakang

Dokumen dasar: **Master Roadmap Eksekusi 6 Bulan** (Des 2026 – Mei 2027) untuk sistem CRM MabelHub — mencakup CRM→SPH engine, procurement tracking (PR/PO/GR), profitability/dashboard, dan after-sales. Gate Bulan 1 (Foundation & Freeze): **29 Desember 2026**.

Stack: Next.js + TypeScript, MongoDB (native driver), hosting Hostinger, deploy dari GitHub (fork developer → repo tim `Dharma203/MabelHub`).

Tabel **Program Improvement** (xlsx) dibuat untuk manajemen: permasalahan → usulan program → target → rencana waktu → PIC → kebutuhan support, fokus ke perubahan codebase (konteks Lampung & Finance dikeluarkan atas permintaan).

---

## 2. Fase 1 — Fondasi: `getDbName()`

**Masalah:** 67 titik hardcode `client.db("MabelHub")` di 44 file route API, sehingga staging dan production tidak terisolasi.

**Tindakan:**
- Codemod otomatis mengganti semua `.db("MabelHub")` → `.db(getDbName())` + auto-import.
- `getDbName()` di `src/lib/mongodb.ts` diperbaiki agar membaca `process.env.MONGODB_DB` dan melempar error jelas bila kosong (sebelumnya ada bug sintaks: `return` di luar fungsi).
- Env `MONGODB_DB=MabelHub` dipastikan terisi di `.env.local`, staging, dan production sebelum deploy (kalau kosong, semua route 500).

**Commit:** `refactor: seragamkan koneksi DB ke getDbName() (67 titik, 44 file)`.

---

## 3. Temuan Keamanan Kritis (ditemukan saat audit, lalu diperbaiki)

| # | Temuan | Dampak | Perbaikan |
|---|---|---|---|
| 1 | `JWT_SECRET` punya fallback `"DEV_SECRET_CHANGE_ME"` di kode | Siapa pun yang baca kode bisa memalsukan token SUPERADMIN bila env kosong | `jwt.ts` dibuat melempar error jika `JWT_SECRET` tidak di-set; dicek terisi di semua environment |
| 2 | `middleware.ts` hanya mengecek **keberadaan** cookie `session`, bukan validitas tanda tangannya | ~43 route API tanpa pengecekan role sendiri otomatis terbuka untuk siapa pun dengan cookie apa pun (`session=x` pun lolos) | Middleware diubah pakai `jose` (`jwtVerify`) untuk verifikasi signature sebelum meloloskan request; berlaku untuk Edge runtime |
| 3 | `/api/download` di `PUBLIC_PATHS` (tanpa auth), menerima parameter `?url=` bebas dan menulis hasil fetch ke `public/geojson/...` | **SSRF** + penulisan file publik tanpa autentikasi dari siapa pun di internet | Route dihapus total; path dikeluarkan dari `PUBLIC_PATHS` |

**Hasil verifikasi setelah rilis** (production `mabel-hub.co.id`):
- `curl` dengan cookie palsu → `401` (sebelumnya `200`)
- `curl /api/download` → `401` (sebelumnya `200`, endpoint sudah tidak ada)

**Catatan infrastruktur:** staging (`mabel-staging.online`) deploy dari branch `Staging` di fork developer; production (`mabel-hub.co.id`) deploy dari branch `main` fork yang sama. Rilis keamanan sempat tertahan ~2 bulan di production karena perbedaan branch ini sebelum disadari.

---

## 4. Fase 2 — RBAC (Role-Based Access Control)

**Sebelum:** definisi `Role` terduplikasi di 6 file (`jwt.ts`, `menu.ts`, `SessionProvider.tsx`, `api/auth/login/route.ts`, `api/users/route.ts`, `add-user/page.tsx`), dengan role lama: `SUPERADMIN, ADMIN, LEADER, SALES, TELEMARKETING, ADMIN SALES` (perhatikan spasi).

**Sesudah:** `src/lib/roles.ts` jadi satu sumber kebenaran.

```
ROLES = SUPERADMIN, ADMIN, LEADER_PROJECT, LEADER, SALES, TELEMARKETING,
        ADMIN_SALES, ADMIN_SPECIALIST, ADMIN_PROCUREMENT, PURCHASING
```

- Role lama `ADMIN SALES` (dengan spasi) **sudah di-rename ke `ADMIN_SALES`** oleh Rama (deviasi awal sudah diperbaiki).
- Role legacy `ADMIN` sengaja **tidak dipetakan dulu** ke role baru manapun — tidak ada user aktif memakainya di production (dikonfirmasi via `distinct("role")`).
- `jwt.ts`, `auth-server.ts` (helper `assertRole`), `menu.ts` (re-export `Role` dari `roles.ts`, 4 role baru dapat entri menu kosong `[]`) semua disatukan ke `roles.ts`.
- `src/app/api/users/route.ts` dan `[id]/route.ts`: validasi role lewat `parseRole()`, mendukung field baru `specialistCategories?: SpecialistCategory[]`.
- `add-user/page.tsx`: dropdown role dinamis dari `ROLE_OPTIONS`, plus `CategoryPicker` (checkbox) untuk role `ADMIN_SPECIALIST`.

**Pagar role baru (sementara):** middleware memblokir `LEADER_PROJECT, ADMIN_SPECIALIST, ADMIN_PROCUREMENT, PURCHASING` dari semua API kecuali `/api/auth/*` dan `/api/notifications`, sampai modul masing-masing (PR/PO/GR, dsb.) dibangun.

---

## 5. Fase 3 — Pengkategorian Produk (`category_mappings`)

Tujuan: memetakan **sub-kategori produk** → **grup spesialis** (untuk auto-split SPH nanti) + **PIC utama/backup** per grup.

### Skema
`src/lib/category-mapping.ts` — koleksi `category_mappings`:
```ts
{ subKategori, subKategoriKey (dinormalisasi), group, picUtamaId, picBackupId, aktif, createdAt, updatedAt }
```
Index unik di `subKategoriKey`. Validasi PIC (`checkPics`): PIC utama & backup wajib akun `ADMIN_SPECIALIST` aktif yang kategorinya cocok.

### API
`src/app/api/category-mappings/route.ts` (GET, POST) dan `[id]/route.ts` (PUT, DELETE) — gate `assertSuperadmin`/`assertAdminOrSuperadmin`.

### Tooling (folder `scripts/`)
| Script | Fungsi |
|---|---|
| `seed-category-mappings.cjs` | Isi `category_mappings` dari `category-mappings.seed.json`, upsert aman diulang, wajib konfirmasi nama DB sebagai argumen |
| `assign-pics.cjs` | Set PIC utama/backup untuk satu grup sekaligus; validasi akun harus Admin Specialist aktif dengan kategori sesuai |
| `check-category-drift.cjs` | Bandingkan file JSON vs database (read-only), deteksi baris hilang/beda grup |
| `migrate-elektronik-split.cjs` | Migrasi sekali-pakai: pecah grup ELEKTRONIK lama jadi 3 sub-grup (lihat §7) |

### Data awal
104 opsi dropdown Sub-Kategori (form E-Procurement, sumber: `/api/parameters`) + `Monitor PC` (dari katalog) + `Smart Classroom` (ditambahkan manual) = **106 baris**.

**Pemetaan final disetujui management** (sebelum split Elektronik di §7):
| Grup | Jumlah |
|---|---|
| ELEKTRONIK | 52 |
| MEUBELAIR | 35 |
| OTHER_PRODUCTS | 14 |
| MAIN_PRODUCT | 5 (PC AIO, Genset, Videotron, Interactive Flat Panel, Smart Classroom) |

PIC utama/backup per grup sudah ditetapkan (akun contoh: `admin.elektronik`, `admin.main`, `admin.other`).

### Bug penamaan yang ditemukan & diperbaiki selama proses
- `grup` vs `group` (field tidak konsisten antara kode dan data) → distandarkan ke `group`.
- `MEBELER` vs `MEUBELAIR` → distandarkan ke `MEUBELAIR` (istilah perusahaan).
- `OTHER_PRODUCT` (tanpa S) vs `OTHER_PRODUCTS` → distandarkan ke `OTHER_PRODUCTS`.
- Salah ketik index MongoDB `subKategoiKey` (hilang huruf "r") → index dihapus & dibuat ulang dengan nama benar.
- Lima baris (`GENSET`, `PANEL ATS`, `VIDEOTRON`, `VIDEOWALL`, `LED DISPLAY PANEL`) sempat tertinggal di grup lama karena seed tidak menimpa baris existing → diperbaiki manual.

---

## 6. Fase 4 — Draf Model Data & Aturan SPH (belum diaktifkan)

File baru, **belum diimpor ke kode manapun** (draft untuk direview sebelum Schema Freeze):

### `src/lib/sph/model.ts`
- Status request: `DRAFT → SUBMITTED → (RETURNED|IN_PROGRESS) → PENDING_APPROVAL → (SPH_RELEASED|REJECTED) → (DEAL|LOST)`, dengan matriks role yang boleh memindahkan tiap transisi (`canTransition`).
- Status task (per grup per SPH): `OPEN → IN_PROGRESS → SUBMITTED → REVISION → IN_PROGRESS`.
- Tipe dokumen: `SphRequest`, `SphTask`, `SphVersion`, `SphItem`, `ItemPricing`.
- Perhitungan pajak: PPN 12%, DPP 11/12 (`computeTax`, dikonfigurasi bukan hardcode).
- Margin kotor: dihitung dari **harga jual** (asumsi, perlu persetujuan management).
- `addBusinessHours()`: hitung SLA dalam jam kerja (default 08.00–17.00 WIB, Senin–Jumat), melewati akhir pekan **dan libur nasional**.

### `src/lib/sph/holidays.ts`
- Data libur dari **SKB 3 Menteri** 2026 & 2027 (18 libur nasional + 8 cuti bersama untuk 2027), cakupan 1 Des 2026 – 31 Des 2027.
- **Keputusan (5 Des 2026): cuti bersama TIDAK dihitung libur** — hanya libur nasional resmi yang dilewati SLA (`COMPANY_FOLLOWS_CUTI_BERSAMA = false`).
- Peringatan otomatis di log bila SLA dihitung di luar rentang data (butuh update tahunan, SKB baru terbit ~September).

Semua logika di atas sudah diuji lewat skrip test terpisah (state machine, pajak, margin, SLA lintas Lebaran/Natal/Tahun Baru) sebelum diserahkan.

---

## 7. Perubahan Terbaru (8 Des 2026): Split Grup ELEKTRONIK

**Keputusan:**
1. Grup `ELEKTRONIK` (52 sub-kategori) dipecah jadi **3 sub-grup** berdasar konteks pemakaian:
   - `ELEKTRONIK_HOME_USE` (23 item — elektronik rumah tangga/personal)
   - `ELEKTRONIK_OFFICE` (18 item — PC, printer, aksesori kantor)
   - `ELEKTRONIK_INSTALASI` (11 item — jaringan, server, kabel)
2. **Aturan backup lintas sub-grup**: PIC *utama* tetap harus kategori persis sama dengan sub-grup; PIC *backup* boleh dari **salah satu** dari ketiga sub-grup Elektronik (saling menutupi).
3. Grup baru **`LAINNYA_MAIN_PRODUCT`** (label "Lainnya & Main Product") — bukan untuk sisa lini Main Product, melainkan **kategori umum** untuk barang yang sama sekali di luar semua grup yang ada (contoh: sapu, pintu, helm). Kosong dulu karena tidak ada sub-kategori existing yang cocok.
4. PIC: `admin.elektronik` memegang ketiga sub-grup sekaligus (satu akun, 3 kategori) sebagai PIC utama; `admin.main` jadi backup lintas ketiganya.

**Implementasi (siap pakai, sudah dikompilasi + diuji unit):**
- `roles.ts`: `SPECIALIST_CATEGORIES` jadi 7 nilai, ditambah `ELEKTRONIK_FAMILY` + helper `backupFamily()`.
- `category-mapping.ts`: `checkPics` memakai `backupFamily(group)` untuk validasi PIC backup.
- `assign-pics.cjs`: logika sama direplikasi (tidak lewat TypeScript, jalan langsung ke DB).
- `migrate-elektronik-split.cjs`: migrasi sekali pakai (pindahkan 52 baris `category_mappings`, update kategori 2 akun existing, sinkronkan `category-mappings.seed.json`).

Urutan eksekusi: migrasi → `assign-pics` 3x (satu per sub-grup) → `check-category-drift` (harus `OK`).

---

## 8. Status & Item Terbuka

### Selesai
- [x] `getDbName()` terisolasi per environment
- [x] Celah keamanan (`JWT_SECRET`, middleware, `/api/download`) ditutup — diverifikasi di production
- [x] RBAC: 9→10 role (termasuk rename `ADMIN_SALES`), `roles.ts` sebagai sumber tunggal
- [x] `category_mappings`: 106 baris dipetakan ke grup (versi awal), PIC terisi
- [x] Draf model data SPH + state machine + SLA (termasuk libur nasional) — menunggu review sebelum dipakai

### Masih berjalan (per 8 Des 2026)
- [ ] Jalankan `migrate-elektronik-split.cjs` + `assign-pics.cjs` (3x) + verifikasi `check-category-drift`
- [ ] Commit & rilis perubahan split Elektronik ke staging → production
- [ ] Tambahkan `SMART CLASSROOM` ke daftar Sub-Kategori di halaman Parameter (supaya muncul di dropdown E-Procurement)
- [ ] Keputusan "Monitor PC" (katalog) vs "MONITOR" (dropdown E-Procurement) — dua nama berbeda untuk kemungkinan barang yang sama

### Menunggu keputusan management (7 Keputusan Governance, gate 29 Des 2026)
1. Platform: **Custom CRM MabelHub** — ✅ dikonfirmasi
2. Pemetaan sub-kategori → grup spesialis — ✅ sebagian besar dikonfirmasi (lihat §5 & §7)
3. PIC utama & backup per grup — ✅ terisi untuk grup lama, perlu diisi ulang untuk 3 sub-grup Elektronik baru
4. Matriks SLA per tahap — sebagian: 8 jam kerja per task (dikonfirmasi), jam kerja 08.00–17.00 WIB (dikonfirmasi)
5. Batas kewenangan diskon/margin Leader — **belum**
6. Aturan Partial Release — **belum didefinisikan sama sekali** (ditanya balik: "memang ada aturan ini?")
7. Aturan eskalasi SLA — arahan awal: **tidak boleh ada task yang melewati deadline sama sekali** (perlu diterjemahkan jadi mekanisme teknis: notifikasi dini sebelum deadline, bukan sekadar eskalasi setelah telat)

### Belum dikerjakan (backlog, bukan prioritas saat ini)
- Audit menyeluruh ~43 route API yang tidak punya pengecekan role sendiri (saat ini hanya dijaga middleware login)
- Halaman admin untuk kelola `category_mappings` (saat ini hanya lewat script/API langsung)
- Skema koleksi lain dari roadmap Bulan 1: `suppliers`, `sph_requests/tasks/versions` (draft ada, belum live), `purchase_requisitions`, `purchase_orders`, `goods_receivings`, `project_costing`, `warranty_records`
- Keputusan stack testing (Jest/Playwright vs kerangka Cucumber yang sudah ada tapi belum terpasang paketnya)
- 2 bug lama yang sudah ada sebelum sesi ini dimulai: `plan-activity/add/page.tsx` (tipe `institusiKerja` duplikat, fungsi `pickEntity` tidak terdefinisi), `menu.ts` baris ~352 (entri menu kosong)
- Rename `NEXT_PUBLIC_SHEETDB_URL`/`NEXT_PUBLIC_SHEETS_WEBAPP_URL` (awalan publik tidak perlu, meski saat ini tidak berisiko karena dipakai di kode server)
- Evaluasi ulang `fotoUtama` berupa base64 ~830KB per produk di `katalog_produk` (risiko performa saat data membesar)
- Pertimbangan arsitektur: tetap Node.js untuk CRM; Go/Python baru dipertimbangkan khusus untuk modul Absensi & Payroll di masa depan (belum dimulai)

---

## 9. Referensi Cepat

**File kunci (kode):**
- `src/lib/roles.ts` — definisi role & kategori spesialis
- `src/lib/mongodb.ts` — `getDbName()`, koneksi client
- `src/lib/jwt.ts`, `src/lib/auth-server.ts` — sesi & otorisasi
- `src/middleware.ts` — verifikasi JWT + pagar role baru
- `src/lib/category-mapping.ts` — logika & validasi PIC
- `src/lib/sph/model.ts`, `src/lib/sph/holidays.ts` — draf modul SPH (belum aktif)

**Scripts (folder `scripts/`):**
- `seed-category-mappings.cjs`, `assign-pics.cjs`, `check-category-drift.cjs`, `migrate-elektronik-split.cjs`, `category-mappings.seed.json`

**Infrastruktur:**
- Staging: `mabel-staging.online` ← branch `Staging` (fork developer)
- Production: `mabel-hub.co.id` ← branch `main` (fork developer)
- Rilis ke tim: PR dari `Staging`/`main` fork ke `main` repo `Dharma203/MabelHub`
- Database: MongoDB Atlas, `MabelHub` (production, dipakai langsung untuk development atas persetujuan tech lead)
