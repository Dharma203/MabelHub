<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

# AGENTS.md — MabelHub

Panduan kerja untuk siapa pun (manusia atau agen) yang mengubah kode di repo ini.
Baca bagian **Alur Pengerjaan** sebelum mulai, dan **Standarisasi Kode** sebelum commit.

## Ringkasan Proyek

- **Stack**: Next.js 16 (App Router, `next dev --webpack`), React 19, TypeScript `strict`, lint `eslint` (flat config), test `jest` + Testing Library.
- **Basis data**: MongoDB lewat driver `mongodb` (akses langsung via `clientPromise`) — lihat `src/lib/mongodb.ts`. Ada juga `mongoose`/`@prisma/client` di dependensi, tapi modul baru mengikuti pola driver langsung.
- **Styling**: komponen portal sendiri di `src/components/ui` + `src/components/layout` (gaya `.qms` di `portal-base.css`/`portal-extra.css`). Tailwind v4 hanya untuk halaman lama.
- **Bahasa**: UI dan pesan error berbahasa Indonesia; nama variabel/fungsi/tipe berbahasa Inggris.
- **Alias import**: `@/*` → `src/*` (lihat `tsconfig.json`).

## Struktur Direktori

```
src/app/            Halaman (App Router) + API route (src/app/api/**/route.ts)
src/components/     Komponen UI; src/components/ui + layout = komponen global portal (standar wajib)
src/lib/            Logika domain murni + helper (banyak file *.test.ts berdampingan)
src/hooks/          Custom React hook
src/utils/          Utilitas lintas modul
src/middleware.ts   Gating role & proteksi /api
test/               Test integrasi API (kontrak route) + helpers fake-mongo
src/test/           Test unit yang dulu dipisah (sebagian sudah dipindah ke src/lib)
scripts/            Skrip seed & migrasi (CommonJS dijalankan manual)
docs/               Dokumen kontrak & roadmap
```

## Alur Pengerjaan

1. **Pahami dulu, jangan menebak.** Baca kode yang akan diubah dan modul yang berdekatan (`src/lib` untuk aturan domain, `route.ts` untuk kontrak API, halaman untuk UI). Jangan mengubah kode yang belum dibaca.
2. **Cek Next.js 16.** API/konvensi bisa berbeda dari pengetahuan umum. Rujuk `node_modules/next/dist/docs/` bila ragu (lihat blok di atas).
3. **Pisahkan logika domain dari I/O.** Aturan bisnis, validasi, normalisasi, filter, dan transisi status masuk ke `src/lib/<modul>.ts` sebagai fungsi murni. Route/halaman hanya memanggil fungsi itu + I/O (DB, fetch). Tujuannya: aturan yang sama dipakai di API, halaman, dan parser Excel.
4. **Ikuti pola modul yang ada.** Contoh acuan: `src/lib/supplier.ts` (data + filter + normalisasi), `src/lib/e-procurement-claims.ts` (klaim & status per kategori), `src/lib/specialist-scope.ts` (cakupan admin).
5. **Rute API**: `src/app/api/**/route.ts`, `export async function GET/POST/PUT/DELETE(req)`. Baca `params` async (`{ params }: { params: Promise<{ id: string }> }` lalu `await params`), atau pakai `getParams` dari `src/lib/api-helpers`.
6. **Autentikasi/otorisasi**: guard di awal handler lewat `src/lib/auth-server.ts` — `assertLoggedIn`, `assertRole`, `assertSuperadmin`, `assertAdminOrSuperadmin`, `assertEProcAdmin`. Bentuk balikan `{ ok, session } | { ok:false, status, error }`; langsung balas `NextResponse.json({ error }, { status })` bila `!ok`.
7. **Cakupan per peran**: bila fitur bertingkat per Admin Specialist/kategori, gunakan `specialistScope` + helper klaim di `src/lib/e-procurement-claims.ts` — jangan menulis ulang logika cakupan.
8. **Menu & akses**: menu sidebar bersumber dari `MENUS_BY_ROLE` di `src/lib/menu.ts`. Saat menambah halaman berperan baru, tambahkan menunya di sini **dan** izin API-nya di `src/middleware.ts`. Redirect pasca-login ada di `src/app/page.tsx` dan `src/components/auth/LoginForm.tsx`.
9. **Tulis/ubah test** untuk logika domain (lihat bagian Testing). Jalankan verifikasi lokal (bagian Perintah) sebelum commit.
10. **Commit & branch** sesuai bagian Git.

## Standarisasi Kode

### TypeScript
- Mode `strict` aktif — tidak boleh error `tsc`. Hindari `any`; kalau terpaksa, sempitkan (`unknown` + guard) atau beri alasan singkat. `any` hanya boleh longgar di file test/mock (lihat eslint override).
- Definisi tipe eksplisit untuk dokumen DB (`SupplierDoc`, `StatusDoc`, `Claims`, dll). Gunakan `type`/`interface` per file, jangan duplikasi bentuk data antar modul — impor dari `src/lib`.
- Nama: `PascalCase` untuk tipe/komponen, `camelCase` untuk variabel/fungsi, `UPPER_SNAKE_CASE` untuk konstanta modul (`SUPPLIER_COLLECTION`, `LIST_PROJECTION`).
- Gunakan `import type` untuk tipe murni.

### Gaya Penulisan
- Ikuti prettier/code style yang sudah ada: 2 spasi, titik koma konsisten per file, kutip mengikuti file sekitar.
- Import dikelompokkan: paket eksternal → `@/` internal → relatif. Pakai alias `@/` untuk lintas folder.
- Fungsi kecil & bernama jelas; hindari abstraksi yang belum dibutuhkan. Satu file = satu tanggung jawab domain.
- Tidak menambah komentar dekoratif. Komentar hanya untuk alasan/niat yang tidak jelas dari kode (contoh: `// 🔒 lock`, penjelasan why, bukan what). JSDoc singkat di atas fungsi domain publik dipersilakan.
- Pesan error/validasi untuk pengguna berbahasa Indonesia; teks status/enum internal konsisten dengan yang ada (`Drafting`, `Hold`, `Cancel`, `Done`).

### API Route
- Selalu bungkus operasi DB/parsing dengan `try/catch`; kembalikan `NextResponse.json({ error: "<pesan>" }, { status })` yang rapi, jangan membocorkan stack trace.
- Query baca: terapkan pagination (`page`, `pageSize` dengan batas maks), `projection` eksplisit (jangan kirim `_id` mentah bila kontrak meminta), dan `sort` stabil.
- Status HTTP konsisten: `401` belum login, `403` tidak berwenang, `400` input tidak valid, `404` tidak ditemukan, `409` konflik/status tidak boleh, `500` gagal server.
- Validasi input di batas sistem (body/query dari klien). Jangan memvalidasi ulang hal yang dijamin internal.
- Operasi tulis: set `updatedAt`/`updated_by` sesuai pola modul; tangani duplicate key (`isDuplicateKeyError`) untuk koleksi ber-unique index.

### Data / MongoDB
- Akses DB: `const client = await clientPromise; const db = client.db(getDbName());` (`src/lib/mongodb.ts`).
- Pertahankan index lewat fungsi `ensure*Indexes(db)` yang ada sebelum query berat.
- Jangan menulis field dokumen ad-hoc di route; taruh skema & proyek di `src/lib`.

### UI (React / Next)
- Halaman interaktif: `"use client"` di baris pertama; data sesi lewat `useSession()` dari `@/components/session/SessionProvider`.
- **Standar frontend ini WAJIB** untuk semua UI baru dan perubahan UI. **Pakai komponen global portal** (`src/components/ui`, `src/components/layout`; tabel di bawah). Jangan memakai shadcn/Metronic/ReUI atau komponen custom untuk UI baru; bila tidak ada komponen portal yang cocok, tanyakan dulu atau tambahkan komponen global baru (lihat "Menambah komponen global").
- **Komponen portal** diimpor per file (`@/components/ui/<nama>`), dan gayanya di-scope ke kelas `.qms`. Halaman di luar shell QMS harus dibungkus `PortalScope` (`@/components/layout/portal-scope`, sekaligus memuat CSS-nya); shell QMS sudah melakukannya sendiri.

  | Kebutuhan | Komponen (file) |
  |---|---|
  | Pembungkus gaya (wajib di luar shell QMS) | `PortalScope` (`layout/portal-scope`) |
  | Panel/kartu berjudul + aksi, kondisi kosong | `Panel`, `EmptyRow` (`ui/panel`) |
  | Tabel data (pagination, baris bisa diklik via `rowHref`/`onRowClick`) | `DataTable`, `Pager`, `usePagination` (`ui/data-table`) |
  | Kotak cari | `SearchBox` (`ui/search-box`) |
  | Lencana status berwarna (pemetaan status domain → `tone` oleh pemanggil) | `ToneBadge` (`ui/tone-badge`) |
  | Tab | `Tabs` (`ui/tabs`) |
  | Saklar tampilan/jenis data | `ViewSwitch` (`ui/view-switch`) |
  | Dialog | `Modal` (`ui/modal`) |
  | Loading / error + "Coba lagi" | `AsyncState`, `ErrorBox` (`ui/async-state`) |
  | Kartu ringkasan angka | `StatGrid` (`ui/stat-grid`) |
  | Membungkus halaman Tailwind/shadcn lama di dalam portal | `LegacyEmbed` (`ui/legacy-embed`) |

- **Menambah komponen global**: komponen UI yang bisa dipakai lintas modul ditaruh di `src/components/ui/` (atau `layout/` bila berupa kerangka halaman), satu file per komponen, bukan di `src/app/<modul>/`. Isinya presentasional murni: data & aksi lewat props, tanpa mengimpor context/hook domain. Gaya tambahan masuk ke `layout/portal-base.css`/`portal-extra.css` dengan awalan `.qms`. Komponen terikat domain (mis. `TaskTable`, `PortalDashboard`) tetap di `src/app/qms/` dan menyusun komponen global.
- **Tata letak dashboard/halaman QMS (wajib sejajar)**:
  - Jarak antar kartu/blok selalu 16px, dari `gap` kontainer (`.dashboard` = flex kolom gap 16, `.content-grid`/`.chart-row`/`.pie-row` gap 16). Jangan menambah `margin-top` pada blok di dalam `.dashboard`.
  - Baris multi-kolom memakai grid 6 kolom (`content-grid six`): 2 kolom (mis. 3 kartu sama lebar) atau 4 + 2 supaya tepi kartu antar baris lurus. `pie-row` (3 kartu), `figure-band` (3 angka), dan `content-grid six` memakai kolom + gap yang sama.
  - Padding isi kartu/sel tabel 20px (judul panel, `panel-body`, sel pertama/terakhir tabel) supaya teks sejajar dengan judul di atasnya. Kartu sebaris sama tinggi (`align-items:stretch`), kosong tidak masalah.
  - Tabel peran QMS (`qms-compact`) harus muat di layar laptop tanpa scroll horizontal; scroll hanya muncul di layar lebih kecil bila memang tidak muat.
- **Ukuran seragam**: pakai ukuran bawaan (tinggi 36px). Jangan memberi `size="lg"`/`variant="lg"` atau menimpa tinggi, radius, dan font kontrol lewat `className`. Ikon di tombol `size-4`.
- Gabungkan class dengan `cn` dari `@/lib/utils`. Tema terang saja (tanpa varian `dark:`).
- State loading/error/kosong wajib ditangani (halaman portal: `AsyncState`, `ErrorBox`, `EmptyRow`; halaman lama: `Loader2`, `ErrorNotice`, `EmptyState`).
- Fetch ke API: tangani `!res.ok` dan JSON kosong (`await res.json().catch(() => ({}))`).

### Aksesibilitas & UX
- Kontrol harus punya label atau `aria-label`; tombol ikon wajib `title`/`aria-label`.
- Jangan menonaktifkan input secara diam-diam tanpa petunjuk (beri placeholder alasan, mis. "Pilih Ring dahulu").

## Testing

- **Kerangka**: `jest` via `next/jest`, environment default `jsdom`, `testTimeout: 30000`. Test API memakai `/** @jest-environment node */`.
- **Lokasi & nama**: unit/domain `src/lib/<modul>.test.ts` di samping modulnya; integrasi route di `test/<area>.api.test.ts`; komponen di `test/<nama>.test.tsx`.
- **API test**: pakai `createFakeDb` dari `test/helpers/fake-mongo.ts` (mengevaluasi filter/sort/skip/limit/$set sungguhan) dan mock `@/lib/mongodb` + `@/lib/auth-server`. Mock fungsi guard yang dipakai handler (mis. sediakan `assertEProcAdmin` bila route memanggilnya). Uji **hasil**, bukan implementasi.
- Uji perilaku penting: validasi input, otorisasi per peran, transisi status, pagination/filter, dan kasus tepi (data tak ditemukan, konflik 409).
- **Jangan buat `__mocks__/mongodb.ts`**: Jest memakainya juga sebagai pengganti paket npm `mongodb` sehingga `ObjectId` jadi `undefined`. Mock klien DB ada di `test/helpers/mongodb-client-mock.ts`. Test yang mengimpor driver asli perlu `/** @jest-environment node */`.

## Perintah (Verifikasi Sebelum Commit)

```bash
npm install            # bila dependency berubah
npx tsc --noEmit       # typecheck — wajib bersih
npm run lint           # eslint
npm test               # atau: npx jest <path> untuk file tertentu
npm run build          # pastikan bundling & prerender lolos
```

Minimal jalankan `tsc --noEmit` dan test terkait; untuk perubahan yang menyentuh build/routing, jalankan `npm run build`.

## Git

- Branch fitur berbasis `staging` (mis. `feature/<nama>`, `fix/<nama>`). Jangan commit langsung ke `staging`/`main`; pakai PR.
- Pesan commit deskriptif (Conventional-ish): `feat:`, `fix:`, `refactor:`, `test:`, `chore:`, `docs:` + ringkas apa dan mengapa. Contoh: `feat: implement e-procurement status management with tests`.
- Commit kecil dan terfokus; sertakan test untuk perubahan perilaku.
- **Restore/merge lintas branch**: ambil versi **terbaru per-file**, jangan checkout borongan satu branch — jangan pernah menimpa pekerjaan yang lebih baru dengan versi lama. Verifikasi tiap file (isi & test) sebelum menyimpulkan.
- Jangan commit `node_modules`, `.next`, file env, atau artefak build.
