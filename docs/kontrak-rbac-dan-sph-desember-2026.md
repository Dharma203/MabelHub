# Draf Matriks RBAC & Kontrak Skema/API SPH

**Status:** DRAFT — MENUNGGU PENGESAHAN (Gate 29 Desember 2026)  
**Snapshot:** 7 Desember 2026  
**Referensi:** [roadmap-mabelhub-desember-2026-mei-2027.md](./roadmap-mabelhub-desember-2026-mei-2027.md), `src/lib/roles.ts`, `src/lib/category-mapping.ts`, `src/lib/sph/model.ts`, `src/lib/sph/holidays.ts`

> Dokumen ini menjadi acuan freeze skema, RBAC, kontrak API, dan keputusan bisnis sebelum implementasi modul SPH dimulai pada Januari 2027. Keputusan yang masih bertanda **MENUNGGU KEPUTUSAN** tidak boleh dikunci permanen di kode sebelum disahkan pemilik keputusan.

---

## 1. Matriks RBAC (9 Role Target + Legacy `ADMIN`)

### 1.1 Daftar Role
9 role target (`src/lib/roles.ts`):
`SUPERADMIN`, `LEADER_PROJECT`, `LEADER`, `SALES`, `TELEMARKETING`, `ADMIN_SALES`, `ADMIN_SPECIALIST`, `ADMIN_PROCUREMENT`, `PURCHASING`.

Catatan kompatibilitas legacy `ADMIN`:
- `ADMIN` tetap dipertahankan di `ROLES` (`src/lib/roles.ts`) sebagai role legacy.
- Hasil audit database utama (`MabelHub`, 7 Des 2026): **0 user aktif** memakai role `ADMIN`, tetapi akun `ADMIN` (jika ada di staging/lingkungan lain) tidak dimigrasikan atau dihapus tanpa keputusan eksplisit.

---

### 1.2 Matriks Akses Halaman & Modul

Keterangan: **R** = Read/Lihat, **W** = Create/Edit, **A** = Approve/Validate/Decide, **RO** = Read-Only (hanya baca), **—** = Tidak ada akses.

| Halaman / Modul | SUPERADMIN | LEADER_PROJECT | LEADER | SALES | TELEMARKETING | ADMIN_SALES | ADMIN_SPECIALIST | ADMIN_PROCUREMENT | PURCHASING |
|---|---|---|---|---|---|---|---|---|---|
| Telemarketing (`/input-database`, `/tracking-database`, `/tracking-broadcast`, `/tracking-call`, `/report-progres`) | R/W/A | — | — | — | R/W | — | — | — | — |
| Database Prospek & Instansi (`/database-prospek`, `/instansi`, `/tambah-instansi`) | R/W/A | R | R/W | R/W (miliknya/tim) | R/W (prospek) | R *(pending)* | — | — | — |
| Visit / CRM (`/dashboard-request`, `/plan-activity`, `/rekapitulasi-visit`, `/tracking-*`) | R/W/A | R | R/W/A (tim) | R/W (miliknya) | — | R *(pending)* | — | — | — |
| Plan & Realisasi Sales (`/sales-report-system`, `/list-plan`, `/realisasi-plan`, `/validasi-sales`, `/monitoring-leader`) | R/W/A | R | R/W/A | R/W | — | — | — | — | — |
| **SPH Request (CRM → SPH)** *(Jan 2027)* | R/W/A | R | R/W (tim) | R/W (miliknya) | — | R/W | — | — | — |
| **SPH Validasi Admin Sales** *(Jan 2027)* | R/W/A | R | R | RO | — | R/W/A (validasi & outcome) | — | — | — |
| **SPH Specialist Workspace** *(Jan 2027)* | R/W/A | R | — | — | — | RO | R/W *(khusus grup miliknya)* | — | — |
| **SPH Approval Leader** *(Jan 2027)* | R/W/A | R/W/A | *(pending)* | — | — | RO | RO *(task miliknya)* | — | — |
| Katalog Produk (`/katalog-produk`, `/produk`) | R/W/A | R | R | R | R | R | R | R | R |
| Kelola Katalog & Mapping (`/katalog-produk/kelola`, `/katalog-produk/tambah`) | R/W/A | — | — | — | — | — | R/W *(usulan supplier/HPP)* | — | R/W *(harga/stok)* |
| **Kontrak, PR, PO, GR** (`/kontrak`, `/dokumentasi-project`, hilir *Feb 2027*) | R/W/A | R | R (status) | RO (status GR) | — | RO (status GR) | — | R/W (kontrak, PR, GR) | R/W (PO) |
| **Costing, Dashboard Eksekutif & Warranty** (`/data-project`, *Apr 2027*) | R/W/A | R/A (costing/KPI) | R (pipeline tim) | RO (insentif sendiri) | — | R (SLA) | R (SLA grup) | R (fulfillment) | R (PO cost) |
| Manajemen (`/add-user`, `/teams`, `/parameters`, mapping kategori) | R/W/A | — | — | — | — | — | — | — | — |
| Arsip E-Procurement lama (`/e-procurement`, `/rekapitulasi-Eproc`, `/e-procurement-response`) | R/W *(RO pasca-cutover)* | — | R/W *(RO pasca-cutover)* | R/W *(RO pasca-cutover)* | — | — *(saat ini ditolak API)* | — | — | — |

---

### 1.3 Matriks Akses Objek & Aksi (CRUD + Workflow)

Keterangan: **C** = Create, **R** = Read, **U** = Update, **D** = Delete/Deactivate, **A** = Approve/Validate/Decide/Confirm.

| Objek / Koleksi | SUPERADMIN | LEADER_PROJECT | LEADER | SALES | ADMIN_SALES | ADMIN_SPECIALIST | ADMIN_PROCUREMENT | PURCHASING |
|---|---|---|---|---|---|---|---|---|
| `category_mappings` | C/R/U/D | R | — | — | — | — | — | — |
| `katalog_produk` | C/R/U/D | R | R | R | R | R/U *(HPP/spec bila diizinkan)* | R | R/U *(harga/supplier)* |
| `suppliers` | C/R/U/D | R | — | — | — | C/R/U *(grup miliknya)* | R | C/R/U |
| `sph_requests` | C/R/U/A | R/A | C/R/U *(tim)* | C/R/U *(miliknya, status DRAFT/RETURNED)* | C/R/U/A *(validasi, DEAL/LOST)* | R *(header item relevan saja)* | R *(saat `SPH_RELEASED`)* | — |
| `sph_tasks` | C/R/U/A | R/A *(kirim revisi)* | — | — | R *(pantau progres/SLA)* | R/U *(khusus `group ∈ specialistCategories` & PIC terkait)* | — | — |
| `sph_versions` | R *(immutable)* | C/R *(terbentuk saat decision)* | R *(tim)* | R *(miliknya saat released)* | R | R *(bagian grupnya)* | R *(saat released)* | — |
| `purchase_requisitions` | C/R/U/A | R/A | — | — | RO | — | C/R/U *(buat PR dari DEAL)* | R |
| `purchase_orders` | C/R/U/A | R/A | — | — | — | — | R | C/R/U *(terbitkan PO)* |
| `goods_receivings` | C/R/U/A | R | — | RO | RO | — | C/R/U/A *(GR Confirm)* | R |
| `project_costing` | C/R/U/A | R/A | RO | RO | RO | — | R/U *(biaya logistik/ops)* | R *(nilai PO)* |
| `warranty_records` | C/R/U/D | R | — | R *(tiket klaim)* | R | R/U *(tiket teknis grupnya)* | C/R/U *(auto dari GR/BAST)* | R |

---

### 1.4 Aturan Enforcement Backend (Wajib)

Menyembunyikan menu di sidebar (`src/lib/menu.ts`) **bukan** kontrol akses. Setiap endpoint wajib menegakkan aturan berikut:

1. **Middleware Gate (`src/middleware.ts`)**:
   - `NEW_ROLES` (`LEADER_PROJECT`, `ADMIN_SPECIALIST`, `ADMIN_PROCUREMENT`, `PURCHASING`) saat ini dibatasi hanya ke `NEW_ROLE_API_ALLOW` (`/api/auth/`, `/api/notifications`). Prefix API modul baru (`/api/sph`, `/api/suppliers`, dll.) hanya ditambahkan ke allowlist setelah handler backend-nya memiliki guard role sendiri.
   - Pertimbangkan memasukkan `ADMIN_SALES` ke pembatasan prefix API sampai matriks final disahkan (saat ini menu `ADMIN_SALES` sudah dikosongkan di `src/lib/menu.ts`).
2. **Guard Helper (`src/lib/auth-server.ts`)**:
   - `assertAdminOrSuperadmin()` hanya meloloskan `['SUPERADMIN', 'ADMIN']` (perubahan sudah diterapkan).
   - `assertLeaderOrSales()` hanya meloloskan `['LEADER', 'SALES']` (perubahan sudah diterapkan).
   - Endpoint baru wajib memakai `assertRole(req, [...])` secara eksplisit per method HTTP.
3. **Isolasi Kategori `ADMIN_SPECIALIST`**:
   - Setiap query baca/tulis pada `sph_tasks` untuk role `ADMIN_SPECIALIST` wajib memfilter `group: { $in: user.specialistCategories }` dari data user aktif di DB (bukan hanya dari input client) dan memeriksa `picId` / `backupPicId` bila aturan PIC aktif berlaku.
   - Akses lintas kategori wajib mengembalikan HTTP `403 Forbidden`.
4. **Celah Kode Saat Ini yang Harus Ditutup Pasca-Pengesahan**:
   - Guard client-side di 7 halaman lama (`/e-procurement`, `/plan-activity`, `/plan-activity/add`, `/rekapitulasi-visit`, `/tracking-b2b`, `/tracking-b2g`, `/tracking-satker`) masih menyebut `ADMIN_SALES` meski API backend (seperti `/api/e-procurement/requests`) menolak dengan `403`. Setelah tabel 1.2 disahkan, selaraskan halaman-halaman tersebut agar konsisten dengan backend.

---

## 2. Skema Koleksi & Indeks MongoDB (10 Koleksi)

Semua koneksi wajib memakai `getDbName()` (`src/lib/mongodb.ts`). Koleksi lama `eproc_requests` dan `eproc_history` **tidak diubah** dan direncanakan menjadi arsip read-only saat cutover Maret 2027.

### 2.1 Fondasi (Sudah Ada)
1. **`category_mappings`** (`src/lib/category-mapping.ts`)
   - Field: `subKategori: string`, `subKategoriKey: string`, `group: SpecialistCategory` (`MEUBELAIR | ELEKTRONIK | MAIN_PRODUCT | OTHER_PRODUCTS`), `picUtamaId: string | null`, `picBackupId: string | null`, `aktif: boolean`, `createdAt: Date`, `updatedAt: Date`.
   - Indeks: `{ subKategoriKey: 1 }` (`unique: true`).
   - Keputusan sementara: `picBackupId` diizinkan `null` (saat ini 106/106 mapping memiliki `picUtamaId` valid dan `picBackupId: null`).

### 2.2 Core SPH (`src/lib/sph/model.ts` — Target Jan 2027)
**State Machine `sph_requests.status`**:
`DRAFT` → `SUBMITTED` (SALES/LEADER/ADMIN_SALES/SUPERADMIN) → `RETURNED` atau `IN_PROGRESS` (ADMIN_SALES/SUPERADMIN) → `PENDING_APPROVAL` (SYSTEM saat semua task `SUBMITTED`) → `SPH_RELEASED` / `IN_PROGRESS` (revisi) / `REJECTED` (Approver) → `DEAL` / `LOST` (ADMIN_SALES/SUPERADMIN).

**State Machine `sph_tasks.status`**:
`OPEN` → `IN_PROGRESS` → `SUBMITTED` → `REVISION` → `IN_PROGRESS`.

2. **`suppliers`**
   - Field: `code: string`, `namaSupplier: string`, `kategoriGroups: SpecialistCategory[]`, `picNama: string`, `picTelepon: string`, `picEmail: string`, `alamat: string`, `npwp: string | null`, `termsPembayaran: string`, `leadTimeHari: number | null`, `aktif: boolean`, `createdById: string`, `createdAt: Date`, `updatedAt: Date`.
   - Indeks: `{ code: 1 }` (`unique: true`), `{ namaSupplier: 1 }`, `{ kategoriGroups: 1, aktif: 1 }`.

3. **`sph_requests`**
   - Field: `code: string` (unik, mis. `SPH-202612-0001`), `status: SphStatus`, `currentVersion: number` (mulai `1`), `crm: { klpd, institusi, satuanKerja, visitId, salespersonId }`, `requestedById: string`, `deadlineUsulan: Date | null`, `catatanHeader: string`, `items: SphItem[]` (`itemId`, `katalogProdukId`, `namaProduk`, `merek`, `subKategori`, `spesifikasi`, `qty`, `satuan`, `paguPerItem`, `hargaTayang`, `catatan`), `validation: { decision, byId, at, note } | null`, `release: { byId, at, partial } | null`, `lostReason: string | null` (**wajib** non-kosong jika `status === "LOST"`), `createdAt: Date`, `updatedAt: Date`.
   - Indeks (`SPH_INDEXES.sph_requests`): `{ code: 1 }` (`unique`), `{ status: 1, updatedAt: -1 }`, `{ "crm.salespersonId": 1, createdAt: -1 }`.

4. **`sph_tasks`** (1 task per `group` per `requestId`)
   - Field: `requestId: string`, `requestCode: string`, `group: SpecialistCategory`, `itemIds: string[]`, `picId: string | null`, `backupPicId: string | null`, `status: TaskStatus`, `slaHours: number`, `slaDeadline: Date` (dihitung dengan `addBusinessHours()` + libur `src/lib/sph/holidays.ts`), `escalatedAt: Date | null`, `pricing: ItemPricing[]` (`itemId`, `supplierId`, `supplierCost`, `sellingPrice`, `specialPricing`, `discountPct`, `validityDays`, `stokStatus`, `catatan`), `submittedAt: Date | null`, `createdAt: Date`, `updatedAt: Date`.
   - Validasi Full Package Standard sebelum `SUBMITTED`: setiap `itemId` di task wajib punya `supplierId`, `supplierCost > 0`, `sellingPrice > 0`, `validityDays > 0`, `stokStatus` terisi.
   - Indeks (`SPH_INDEXES.sph_tasks`): `{ requestId: 1, group: 1 }` (`unique`), `{ picId: 1, status: 1 }`, `{ status: 1, slaDeadline: 1 }`.

5. **`sph_versions`** (snapshot immutable tiap versi `v1`, `v2`, dst.)
   - Field: `requestId: string`, `version: number`, `reason: string`, `lines: SphLine[]` (gabungan `SphItem + group + pricing`), `pdfFile: string | null`, `decisions: Array<{ action: "APPROVE" | "REVISION" | "REJECT"; byId: string; at: Date; note: string; taskGroups: SpecialistCategory[] }>`, `createdAt: Date`.
   - Indeks (`SPH_INDEXES.sph_versions`): `{ requestId: 1, version: 1 }` (`unique`).

### 2.3 Hilir Procurement (Target Feb 2027)
6. **`purchase_requisitions`**
   - Field: `prNumber: string`, `sphRequestId: string`, `sphVersion: number`, `contractId: string | null`, `nomorKontrak: string`, `items: Array<{ itemId, namaProduk, qty, satuan, supplierId, estimasiHpp }>`, `status: "DRAFT" | "SUBMITTED" | "APPROVED" | "REJECTED" | "CONVERTED_TO_PO"`, `requestedById: string`, `approvedById: string | null`, `approvedAt: Date | null`, `createdAt: Date`, `updatedAt: Date`.
   - Indeks: `{ prNumber: 1 }` (`unique`), `{ sphRequestId: 1 }`, `{ status: 1, createdAt: -1 }`.

7. **`purchase_orders`**
   - Field: `poNumber: string`, `prId: string`, `sphRequestId: string`, `supplierId: string`, `items: Array<{ itemId, namaProduk, qty, satuan, hargaBeli, subtotal }>`, `totalPo: number`, `status: "DRAFT" | "ISSUED" | "PARTIAL_DELIVERED" | "DELIVERED" | "CANCELLED"`, `issuedById: string`, `issuedAt: Date | null`, `etaDelivery: Date | null`, `createdAt: Date`, `updatedAt: Date`.
   - Indeks: `{ poNumber: 1 }` (`unique`), `{ prId: 1 }`, `{ supplierId: 1, status: 1 }`.

8. **`goods_receivings`**
   - Field: `grNumber: string`, `poId: string`, `sphRequestId: string`, `nomorKontrak: string`, `items: Array<{ itemId, qtyOrdered, qtyReceived, kondisi, serialNumbers: string[] }>`, `status: "DRAFT" | "INSPECTED" | "CONFIRMED" | "DISPUTED"`, `confirmedById: string | null`, `confirmedAt: Date | null`, `bastRef: string | null`, `createdAt: Date`, `updatedAt: Date`.
   - Indeks: `{ grNumber: 1 }` (`unique`), `{ poId: 1 }`, `{ sphRequestId: 1 }`.

### 2.4 Profitability & After-Sales (Target Apr 2027)
9. **`project_costing`**
   - Field: `sphRequestId: string`, `nomorKontrak: string`, `contractValue: number`, `totalPoCost: number`, `approvedExpenses: Array<{ category: "INSTALASI" | "LOGISTIK" | "OPERASIONAL" | "LAINNYA"; amount: number; note: string; approvedById: string; approvedAt: Date }>`, `projectContribution: number`, `incentivePool: number`, `payoutStatus: "CALCULATED" | "APPROVED" | "PAID"`, `payoutApprovedById: string | null`, `payoutApprovedAt: Date | null`, `reconciledByFinance: boolean`, `createdAt: Date`, `updatedAt: Date`.
   - Indeks: `{ sphRequestId: 1 }` (`unique`), `{ nomorKontrak: 1 }`, `{ payoutStatus: 1 }`.

10. **`warranty_records`**
    - Field: `warrantyCode: string`, `grId: string`, `poId: string`, `sphRequestId: string`, `supplierId: string`, `itemId: string`, `serialNumber: string`, `startDate: Date`, `endDate: Date`, `status: "ACTIVE" | "EXPIRED" | "CLAIM_OPEN"`, `tickets: Array<{ ticketId, reportedAt, issue, status, handledById, resolvedAt }>`, `maintenanceSchedule: Date[]`, `createdAt: Date`, `updatedAt: Date`.
    - Indeks: `{ warrantyCode: 1 }` (`unique`), `{ serialNumber: 1 }`, `{ endDate: 1, status: 1 }`.

---

## 3. Kontrak API SPH & Modul Terkait

Semua endpoint wajib mengembalikan JSON konsisten:
- Sukses: `{ data: ... }` (HTTP `200` / `201`)
- Error: `{ error: string }` dengan status standar: `400` (validasi), `401` (belum login), `403` (role/kepemilikan kategori ditolak), `404` (tidak ditemukan), `409` (konflik status transisi / duplikat key).

### 3.1 Sudah Tersedia
| Method & Path | Role Diizinkan | Input / Query Inti | Respons & Aturan |
|---|---|---|---|
| `GET /api/category-mappings` | `SUPERADMIN`, `ADMIN` | — | `{ data: CategoryMappingDoc[] }` urut `group`, `subKategori`. |
| `POST /api/category-mappings` | `SUPERADMIN` | `{ subKategori, group, picUtamaId?, picBackupId? }` | Validasi `checkPics()`; `409` jika `subKategoriKey` duplikat. |
| `PATCH / DELETE /api/category-mappings/[id]` | `SUPERADMIN` | `{ group?, picUtamaId?, picBackupId?, aktif? }` | Update mapping / nonaktifkan. |

### 3.2 Core SPH & Supplier (Target Jan 2027)
| Method & Path | Role Diizinkan | Payload / Query Inti | Respons & Validasi |
|---|---|---|---|
| `GET / POST /api/suppliers` | GET: role SPH/Procurement; POST: `ADMIN_SPECIALIST`, `PURCHASING`, `SUPERADMIN` | `{ code, namaSupplier, kategoriGroups, picNama, picTelepon, ... }` | `201` data supplier; `409` jika `code` duplikat. |
| `PATCH /api/suppliers/[id]` | `ADMIN_SPECIALIST`, `PURCHASING`, `SUPERADMIN` | Field supplier + `aktif` | `200` data supplier terbarui. |
| `GET / POST /api/sph` | GET: `SALES`, `LEADER`, `ADMIN_SALES`, `LEADER_PROJECT`, `SUPERADMIN`; POST: `SALES`, `LEADER`, `ADMIN_SALES`, `SUPERADMIN` | POST: `{ crm: { klpd, institusi, satuanKerja, visitId?, salespersonId }, deadlineUsulan?, catatanHeader?, items[] }` | `201` dokumen `sph_requests` status `DRAFT`, `currentVersion: 1`. GET memfilter milik sendiri untuk `SALES`. |
| `GET / PATCH /api/sph/[id]` | Role SPH sesuai kepemilikan | PATCH: edit header/items saat status `DRAFT` atau `RETURNED` | `409` jika status sudah `IN_PROGRESS` ke atas. |
| `POST /api/sph/[id]/submit` | `SALES`, `LEADER`, `ADMIN_SALES`, `SUPERADMIN` | `{}` | Transisi `DRAFT`/`RETURNED` → `SUBMITTED`. Minimal 1 item valid. |
| `POST /api/sph/[id]/validate` | `ADMIN_SALES`, `SUPERADMIN` | `{ decision: "APPROVED" \| "RETURNED", note }` | Jika `RETURNED`: wajib `note`, status → `RETURNED`. Jika `APPROVED`: panggil `findMapping()` per item; bentuk `sph_tasks` per `group` dengan `slaDeadline` dari `addBusinessHours()`, status → `IN_PROGRESS`. **Blokir (`400`/`409`) jika ada `subKategori` belum terpetakan** (atau PIC wajib sesuai keputusan #5). |
| `GET /api/sph/tasks` | `ADMIN_SPECIALIST`, `ADMIN_SALES`, `LEADER_PROJECT`, `SUPERADMIN` | Query `?status=&requestId=` | Untuk `ADMIN_SPECIALIST`, backend wajib memfilter `group ∈ user.specialistCategories`. |
| `PATCH /api/sph/tasks/[taskId]` | `ADMIN_SPECIALIST` (pemilik grup), `SUPERADMIN` | `{ pricing: ItemPricing[] }` | `403` jika `task.group ∉ user.specialistCategories`. Transisi `OPEN`/`REVISION` → `IN_PROGRESS`. |
| `POST /api/sph/tasks/[taskId]/submit` | `ADMIN_SPECIALIST` (pemilik grup), `SUPERADMIN` | `{}` | Cek Full Package Standard per item (`supplierId`, `supplierCost > 0`, `sellingPrice > 0`, `validityDays > 0`). Bila semua task pada `requestId` berstatus `SUBMITTED`, sistem otomatis menaikkan `sph_requests.status` → `PENDING_APPROVAL` dan menulis snapshot `sph_versions` versi aktif. |
| `POST /api/sph/[id]/decision` | `LEADER_PROJECT`, `SUPERADMIN` *(cek keputusan #3)* | `{ action: "APPROVE" \| "REVISION" \| "REJECT", note, taskGroups?: SpecialistCategory[], partial?: boolean }` | `APPROVE` → `SPH_RELEASED`. `REJECT` → `REJECTED` (wajib `note`). `REVISION` → wajib `taskGroups` non-kosong; hanya task di `taskGroups` yang kembali ke `REVISION`, `currentVersion + 1`, `sph_requests.status` → `IN_PROGRESS`, catat `sph_versions`. |
| `GET /api/sph/[id]/pdf` | Role SPH + `ADMIN_PROCUREMENT` (saat `SPH_RELEASED`) | Query `?version=` | Render PDF resmi (template, rincian pajak `computeTax()`, watermark versi). `409` jika belum `PENDING_APPROVAL`/`SPH_RELEASED`. |
| `POST /api/sph/[id]/outcome` | `ADMIN_SALES`, `SUPERADMIN` | `{ outcome: "DEAL" \| "LOST", lostReason? }` | Hanya dari `SPH_RELEASED`. `LOST` wajib `lostReason` non-kosong. `DEAL` membuka akses pipeline hilir ke `ADMIN_PROCUREMENT`. |

### 3.3 Ringkasan Kontrak Endpoint Hilir & Costing/After-Sales (Freeze Level Tinggi)
| Area & Gate | Endpoint | Role Utama | Fungsi Inti |
|---|---|---|---|
| Hilir PR *(Feb 2027)* | `GET/POST /api/pr`, `POST /api/pr/[id]/approve` | `ADMIN_PROCUREMENT`, `LEADER_PROJECT`, `SUPERADMIN` | Buat PR dari SPH `DEAL` + `/kontrak`; approval sebelum PO. |
| Hilir PO *(Feb 2027)* | `GET/POST /api/po`, `POST /api/po/[id]/issue` | `PURCHASING`, `LEADER_PROJECT`, `SUPERADMIN` | Terbitkan PO per supplier dari PR approved. |
| Hilir GR *(Feb 2027)* | `GET/POST /api/gr`, `POST /api/gr/[id]/confirm` | `ADMIN_PROCUREMENT`, `SUPERADMIN` *(RO: `SALES`, `ADMIN_SALES`)* | Catat penerimaan, serial number, link ke `/dokumentasi-project` (BAST/SP2D). |
| Costing *(Apr 2027)* | `GET/POST /api/project-costing`, `POST /api/project-costing/[id]/approve-payout` | `LEADER_PROJECT`, `SUPERADMIN` *(+ Finance sign-off)* | Hitung margin & `incentivePool`, catat persetujuan pembayaran. |
| Warranty *(Apr 2027)* | `GET/POST /api/warranty`, `POST /api/warranty/[id]/tickets` | `ADMIN_PROCUREMENT`, `ADMIN_SPECIALIST`, `SALES`, `SUPERADMIN` | Auto-generate garansi dari GR/BAST & kelola tiket teknis. |

---

## 4. Keputusan Bisnis — Status & Sign-off Gate 29 Desember

### 4.1 Sudah Diputuskan
| Item | Keputusan | Lokasi Kode |
|---|---|---|
| PIC backup mapping kategori | Sementara boleh kosong (`null`); 106 mapping memakai PIC utama aktif | `src/lib/category-mapping.ts`, DB `category_mappings` |
| Penamaan role kanonis | `ADMIN_SALES` (bukan `ADMIN SALES`); role legacy `ADMIN` dipertahankan tanpa migrasi | `src/lib/roles.ts`, `src/lib/auth-server.ts` |
| Menu & API `ADMIN_SALES` sementara | Menu dikosongkan (`ADMIN_SALES: []`); guard API tidak meloloskan `ADMIN_SALES` sebelum matriks disahkan | `src/lib/menu.ts`, `src/lib/auth-server.ts` |
| Kalender libur nasional 2026–2027 | Menggunakan daftar libur SKB 3 Menteri di `OFF_DAYS` (cakupan `2026-12-01` s.d. `2027-12-31`) | `src/lib/sph/holidays.ts` |

### 4.2 Menunggu Pengesahan Pemilik Keputusan
| # | Item Keputusan | Placeholder / Opsi di Kode Saat Ini | Pemilik Keputusan | Status |
|---|---|---|---|---|
| 1 | Akses final `ADMIN_SALES` di luar modul SPH (CRM, Visit, Prospek, Katalog, E-Proc lama) | Menu saat ini kosong; 7 halaman frontend lama masih menyebut `ADMIN_SALES` | Ops / Management | **MENUNGGU KEPUTUSAN** |
| 2 | Matriks SLA, jam kerja & eskalasi | `WORKDAY` 08:00–17:00 WIB Sen–Jum, `DEFAULT_TASK_SLA_HOURS = 8`, `COMPANY_FOLLOWS_CUTI_BERSAMA = true`, target total ≤ 2 hari; penerima eskalasi belum ditentukan | Ops / Leader Project | **MENUNGGU KEPUTUSAN** |
| 3 | Kewenangan approval SPH, batas diskon/margin & partial release | `APPROVER = ["LEADER_PROJECT", "SUPERADMIN"]`; apakah `LEADER` boleh approve untuk segmen tertentu, batas minimum margin/diskon, dan aturan `partial` release | Management / Leader Project | **MENUNGGU KEPUTUSAN** |
| 4 | Formula Gross Margin & Pajak | `grossMarginPct = (sellingPrice - supplierCost) / sellingPrice`; pajak `TAX = { ppnRate: 0.12, dppFactor: 11/12 }` | Finance / Management | **MENUNGGU KEPUTUSAN** |
| 5 | Perilaku auto-split bila `picUtamaId` kosong atau nonaktif | Rekomendasi roadmap: blokir pembentukan task dan tampilkan error yang dapat ditindaklanjuti (`409`) | Ops / Admin | **MENUNGGU KEPUTUSAN** |
| 6 | Formula `project_costing`, `incentive_pool`, pembulatan & persetujuan payout | Belum dikunci di kode; simulasi 10 proyek historis dijadwalkan Feb 2027 | Finance / Management | **MENUNGGU KEPUTUSAN** |
| 7 | Kriteria target performa & metode ukur | Target 500 ms pada roadmap memerlukan definisi lingkungan & metode ukur sebelum jadi gate Mei 2027 | Engineering / Management | **MENUNGGU KEPUTUSAN** |
