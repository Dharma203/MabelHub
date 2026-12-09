# AGENTS V2 — Standar Coding MabelHub

Dokumen ini mengikat semua perubahan kode di repo ini (manusia maupun agen).
Isinya hanya aturan yang bisa dibuktikan dari kode dan konfigurasi repo.
Kalau sebuah aturan bertabrakan dengan isi `node_modules/next/dist/docs/`, dokumentasi Next menang.

`AGENTS.md` di root dikelola otomatis oleh `next dev` (blok `nextjs-agent-rules`).
Jangan hapus blok itu. Dokumen ini (V2) manual dan tidak ditimpa generator.

---

## 1. Sumber kebenaran

| Hal | Sumber |
|---|---|
| Versi runtime | `package.json` (`next@16`, `react@19`, `eslint@9`, `jest@30`) |
| Aturan Next 16 | `node_modules/next/dist/docs/` — baca file terkait sebelum menulis kode |
| Alias import | `tsconfig.json` → `@/*` = `src/*` |
| Lint | `eslint.config.mjs` (flat config) |
| Test | `jest.config.ts`, `jest.setup.ts`, `cucumber.js` |
| Skema data | tidak ada ORM/skema; bentuk dokumen = tipe di route + `src/lib/*` |

Aturan Next 16 yang sering salah diasumsikan:
- `middleware.ts` **deprecated**, diganti `proxy.ts` (`next/dist/docs/app/api-reference/file-conventions/proxy.md`). Kode lama boleh tetap, kode baru pakai `proxy.ts`.
- `next lint` **dihapus**; `next build` **tidak** menjalankan lint. Lint = `npm run lint` (`eslint` CLI).
- `cookies()`, `headers()`, `params` bersifat **async** — selalu `await`.
- Route handler **tidak** di-cache default; jangan tambah `export const dynamic = "force-dynamic"` tanpa alasan nyata (sudah dipakai di 6 route, pertahankan yang ada).

Dependency baru hanya bila stdlib/framework/paket terpasang tidak cukup.
Terdaftar di `package.json` tetapi **tidak diimpor di mana pun** (jangan dijadikan preseden, dan jangan dipakai tanpa alasan kuat):
`mongoose`, `next-auth`, `zod`, `@prisma/client`, `@tanstack/react-table`, `@tanstack/react-table-devtools`,
`@vis.gl/react-google-maps`, `handlebars`, `seroval`, `@hostinger/mcp`, `react-native-contacts`.
Faktanya tidak ada ORM di repo ini (§6).

---

## 2. Struktur & penamaan

```
src/app/<modul>/page.tsx        halaman (App Router)
src/app/api/<modul>/route.ts    endpoint; sub-resource pakai folder dinamis
src/components/{ui,layout,modals,sidebar,session,theme,auth}
src/hooks/use*.ts               hook data fetch
src/lib/*.ts                    logika murni + akses DB + primitif auth
src/utils/*.ts                  validasi form
test/                           tes lintas modul + helper
tests/features/                 Cucumber (.feature + step definitions)
```

- Berkas: **kebab-case** (`contract-query.ts`, `missing-phone-alert.ts`).
- Folder route API mengikuti nama modul yang ada; jangan menciptakan gaya baru (`tracking-b2b` vs `tracking_b2b` — yang benar memakai hyphen).
- Field dokumen & istilah domain memakai **Bahasa Indonesia apa adanya** (`nomorKontrak`, `tanggalBerakhirKontrak`, `statusAkhir`). Jangan diterjemahkan saat menyentuh kode lama.
- Fungsi/identifier: **camelCase Inggris** untuk primitif teknis (`getDbName`, `escapeRegex`), **Indonesia** untuk konsep domain (`formatBulan`, `hitungSisaHari`).
- Nilai enum domain: `SCREAMING_SNAKE_CASE` (`AKTIF`, `SEGERA_BERAKHIR`, `RILIS KONTRAK`).
- Pemisah kata di nilai status historis **spasi** (`"RILIS KONTRAK"`, `"TERBIT BAST"`). Jangan "merapikan" jadi underscore; itu mengubah data.
- Role: **hanya** pakai konstanta di `src/lib/roles.ts` (`ADMIN_SALES`). String `"ADMIN SALES"` adalah drift lama — jangan ditambah, dan hapus yang tersentuh.

---

## 3. TypeScript

- `strict: true`. Jangan melemahkan `tsconfig.json`.
- **`any` dilarang di kode baru.** Lint menandainya (`warn`), dan `next.config.mjs` memasang `ignoreBuildErrors: true` sehingga `tsc` tidak pernah memblokir build — jadi `any` bisa lolos diam-diam. Ganti dengan tipe eksplisit, `unknown` + narrowing, atau `Record<string, unknown>`.
- `any` hanya boleh di berkas test/mock (sudah di-`off` di `eslint.config.mjs`).
- `@ts-ignore` / `@ts-expect-error` dilarang tanpa alasan satu baris di sebelahnya. `ban-ts-comment` sudah error.
- Tipe respons API dideklarasikan di dekat handler (`type TeamDoc = {...}` di atas `GET`), bukan di file terpisah, kecuali dipakai >1 modul.
- Tipe props komponen: `type XProps = {...}` atau `export interface XProps` bila dipakai pemanggil.

---

## 4. API Route — pola wajib

Setiap `route.ts` mengikuti urutan ini:

```ts
import { NextResponse } from "next/server";
import clientPromise, { getDbName } from "@/lib/mongodb";
import { assertLoggedIn } from "@/lib/auth-server";

export async function GET(req: Request) {
  const gate = assertLoggedIn(req);
  if (!gate.ok)
    return NextResponse.json({ error: gate.error }, { status: gate.status });

  const { searchParams } = new URL(req.url);
  const client = await clientPromise;
  const db = client.db(getDbName());
  // ...
  return NextResponse.json({ data });
}
```

Aturan:
1. **Gate dulu, I/O kemudian.** `assert*` dipanggil sebelum `await clientPromise`/`req.json()` yang mahal, dan sebelum menyentuh query.
2. **Nama DB selalu** `client.db(getDbName())`. Jangan `client.db("MabelHub")` atau konstanta lokal (commit `3f7acdc` menyeragamkan 67 titik; jangan dikembalikan).
3. `NextResponse.json` adalah satu-satunya bentuk respons (582 pemakaian). Jangan mencampur `Response.json`.
4. Bentuk sukses: objek, bukan array telanjang. `{ data }`, `{ data, pagination }`, `{ ok: true }`. Bentuk error: `{ error: "<pesan>" }`.
5. Status: `400` input tidak valid, `401` belum login, `403` role salah, `404` tidak ditemukan, `409` duplikat, `500` kegagalan tak terduga. Pesan error ke klien tidak boleh membocorkan stack/URI/secret.
6. `catch` wajib mengembalikan `NextResponse.json({ error: ... }, { status: 500 })`; jangan menelan error menjadi `200`.
7. Params dinamis: `{ params }: { params: Promise<{ id: string }> }` lalu `const { id } = await params`. Helper `getParams()` di `@/lib/api-helpers` boleh dipakai, tapi `await params` langsung lebih jelas.
8. `ObjectId` dari input: selalu lewat `toObjectId()` (`@/lib/api-helpers`) atau cek `ObjectId.isValid` → `400`. Jangan `new ObjectId(input)` mentah di jalur yang bisa diakses pengguna.
9. Route yang membaca data yang berubah cepat (dashboard, tracking, kontrak) wajib mengirim header no-store yang konsisten:
   ```ts
   const NO_STORE = {
     "Cache-Control": "no-store, no-cache, must-revalidate, proxy-revalidate",
     Pragma: "no-cache",
     Expires: "0",
   };
   ```
10. Satu file `route.ts` = satu resource. Logika query/filter yang dipakai juga oleh halaman/ekspor dipindah ke `src/lib/<domain>-query.ts` (contoh: `contract-query.ts`) agar tabel dan Excel memakai aturan yang sama.

---

## 5. Auth & RBAC

- Primitif session: `src/lib/jwt.ts` (`signSession`, `verifySession`), cookie `session` httpOnly + `sameSite: "lax"` + `secure` di production, umur 7 hari.
- Password: `src/lib/password.ts` (bcrypt cost 10). Jangan hash/compare manual di route.
- Gate: `assertLoggedIn`, `assertRole`, `assertSuperadmin`, `assertAdminOrSuperadmin`, `assertLeaderOrSales` dari `@/lib/auth-server`. Jangan menulis ulang pengecekan role di route.
- Role baru **wajib** ditambahkan ke `ROLES` di `src/lib/roles.ts` + `ROLE_LABELS` + `src/lib/menu.ts` + `NEW_ROLES`/`NEW_ROLE_API_ALLOW` di `src/middleware.ts`, dalam satu perubahan.
- Penambahan role baru tanpa memperbarui keempatnya menghasilkan 403 yang membingungkan; drift inilah penyebab 16 dari 17 error `tsc` saat ini (lihat §14 dan §18).
- Middleware hanya lapis pertama. Endpoint baru tetap butuh gate eksplisit: 43 dari 96 `route.ts` belum memanggil `assert*`/`getSession`; sebagian memang publik (`/api/auth/*`), sisanya utang keamanan — jangan menambah yang baru.

---

## 6. MongoDB

- Driver native (`mongodb`), bukan Mongoose, bukan Prisma. Keduanya terpasang tapi tidak dipakai — jangan dipakai sebagai preseden.
- Koneksi: satu `clientPromise` dari `@/lib/mongodb` dengan pola cache `global` di development. Jangan membuat `MongoClient` baru di route.
- Akses koleksi: `db.collection<DocType>("nama_koleksi")`.
- Index dibuat lewat `ensureIndexes()` yang idempoten dan di-cache di `global` (pola di `src/app/api/contracts/route.ts`). Jangan `createIndex` di jalur request tanpa guard.
- Validasi ada di aplikasi (tidak ada skema DB). Setiap tulis wajib memvalidasi tipe dan batas panjang sebelum `insert`/`update`.
- Proyeksi: untuk daftar, jangan kembalikan field berat; pakai `projection`.
- Nilai yang dicari dari input pengguna lewat regex **wajib** `escapeRegex()` (`src/lib/contract-query.ts`) — bukan menyusun regex dari string mentah (ReDoS/injeksi).
- Tanggal dalam dokumen: string `YYYY-MM-DD` untuk tanggal bisnis (`tanggalKontrak`, `tanggalBerakhirKontrak`), `Date` untuk jejak waktu (`createdAt`, `updatedAt`). Jangan campur keduanya pada field yang sama.

---

## 7. Query, filter, paginasi

- Parameter URL: multi-nilai dipisah koma (`?bulan=1,2,3`), rentang tanggal `dateFrom`/`dateTo`, nilai kosong atau `"Semua"` = tanpa filter.
- `limit`/`pageSize` **wajib** di-clamp: `Math.min(Math.max(n, 1), MAX)`. Batas yang berlaku: `MAX_PAGE_SIZE = 100`, `LEGACY_LIMIT = 500` (mode lama tanpa `page`), `MAX_EXPORT_ROWS = 20_000`. Kode baru memakai konstanta dari `src/lib/contract-query.ts` ketimbang angka literal baru.
- Paginasi selalu di database (`skip`/`limit` + `countDocuments`), bukan `slice` di memori.
- Sort harus **stabil** (kolom unik sebagai tie-breaker) supaya halaman tidak melompat saat ada nilai kembar.
- Parser query dan pembentuk filter tinggal di `src/lib/<domain>-query.ts` sebagai fungsi murni (tanpa DB) agar bisa dites tanpa Mongo.

---

## 8. Tanggal & waktu

- Zona bisnis: **`Asia/Jakarta`**. Konstanta `DEFAULT_TIME_ZONE` ada di `src/lib/contract-status.ts`.
- "Hari ini" dihitung dengan `todayString()` (format `YYYY-MM-DD`, locale `en-CA`), bukan `new Date().toISOString().slice(0,10)` — cara terakhir memakai UTC dan menggeser tanggal di WIB.
- Perbandingan tanggal kontrak dilakukan per **hari kalender** dan tidak membedakan `Date` vs `"YYYY-MM-DD"` (lihat `expiryStatusFilter`). Jangan membandingkan timestamp mentah.
- Tampilan ke pengguna: `toLocaleDateString("id-ID", { timeZone: "Asia/Jakarta" })`.
- Fungsi tanggal baru diletakkan di `src/lib/`, tidak disalin ke `page.tsx`.

---

## 9. Validasi input

- Validasi di **batas kepercayaan saja**: body route, query string, dan form. Jangan memvalidasi ulang data internal antar-fungsi.
- Validasi bentuk (tipe, panjang, enum) dan aturan bisnis dipisah: bentuk di `src/utils/*validation*.ts` (murni, bisa dites), bisnis di route/lib.
- `await req.json().catch(() => ({}))` untuk body JSON yang mungkin rusak, lalu cek field wajib → `400`.
- Pesan validasi ke pengguna berbahasa Indonesia, menyebut nama field yang salah; label field terpusat di `FIELD_LABELS` (`src/utils/validation.ts`), jangan hardcode label baru per halaman.
- Jangan menulis validator baru untuk form yang sudah punya modul (`formValidation.ts`, `formValidationB2B.ts`, `formValidationB2G.ts`, `formValidationPlan.ts`, `formValidationVisits.ts`).

---

## 10. Frontend / React

- `"use client"` **hanya** di berkas yang benar-benar butuh state/efek/event handler. Saat ini 69 berkas klien dari 264 berkas TS/TSX — jangan menambah tanpa kebutuhan interaktif.
- `"use client"` di baris pertama berkas, sebelum import.
- Fetch data: `useEffect` + `AbortController` (pola `src/hooks/useSearchPerusahaan.ts`). Selalu batalkan request saat unmount atau query berubah, dan abaikan error `AbortError`.
- Untuk `fetch` ke API internal, sertakan `credentials: "include"` bila endpoint butuh cookie sesi; untuk data yang tidak boleh basi gunakan `cache: "no-store"`.
- Hook data bersama tinggal di `src/hooks/use*.ts`; jangan menaruh logika fetch yang sama di dua halaman.
- Komponen UI yang dipakai >1 modul tinggal di `src/components/ui` (`Card`, `CardPlan`, `DatePicker`, `SearchableSelect`, `TableCard`) atau `src/components/modals` (`ConfirmModal`, `EditModal`, ...). Gunakan yang ada sebelum menulis markup baru.
- **Jangan menduplikasi helper umum.** Saat ini: `getPageWindow` 10 salinan, `cn` 14 salinan, `formatBulan` 7 salinan. Kode baru wajib memakai satu sumber (tambahkan ke `src/lib/` bila belum ada), bukan salinan ke-15.
- Jangan memakai `localStorage` untuk state sesi/peran; sesi adalah cookie httpOnly dan state dari `SessionProvider`.
- Ekspor Excel/Sheets: pakai modul yang ada (`src/lib/contract-export.ts`, `src/lib/data-project-export.ts`, `src/lib/katalog-excel-helper.ts`, `src/hooks/useExportToSheets.ts`).

---

## 11. UI & styling

- Tailwind v4 lewat PostCSS (`@tailwindcss/postcss`). **Tidak ada** `tailwind.config.js` — jangan membuatnya; token dideklarasikan di `src/app/globals.css` (`@theme inline`, `@variant dark`).
- `globals.css` menetapkan `html { font-size: 11px }` dan menyembunyikan scrollbar. Jangan mengubahnya untuk satu halaman.
- Dark mode: kelas `.dark` via `next-themes` (`ThemeProvider` di `src/app/layout.tsx`). Setiap warna baru harus punya pasangan `dark:`.
- Komposisi className: `cn()` lokal per berkas adalah utang; untuk berkas baru pakai satu implementasi `cn` bersama.
- **Standar kontrol form admin:** pakai `FormField`, `FIELD_CONTROL`, dan `ADMIN_BUTTON` dari `src/components/ui/form-field.tsx` (acuan `/e-procurement`). Kontrol setinggi `3rem` (`h-12`), sudut `rounded-xl`, border `gray-200`, teks `text-sm`; label hitam (`text-slate-900`) dengan tanda wajib merah. Input, textarea, `Select`, dan `SearchableSelect` wajib sama tinggi — jangan biarkan dropdown lebih tinggi dari input. Implementasi acuan: `/supplier`.
- Gambar: pakai `next/image`. `<img>` memicu `@next/next/no-img-element`; kalau butuh `<img>` (mis. data URI), beri alasan di komentar.
- Ikon: `lucide-react`.
- Animasi: `motion/react` (`motion` package), bukan library baru.

---

## 12. Umpan balik ke pengguna

- **`alert()` dilarang di kode baru** (151 pemakaian lama). Gunakan `Toast` (`src/components/Toast.tsx`) untuk sukses, dan `ConfirmModal` untuk konfirmasi destruktif.
- Error dari API ditampilkan dengan pesan dari `error` body; jangan menampilkan `err.message` mentah dari exception jaringan.
- State wajib ada untuk setiap operasi data: loading, kosong, error, sukses. Tombol submit disabled selama request berjalan.

---

## 13. Testing

- Dua lapis:
  - **Unit/komponen** — Jest 30 + Testing Library, `testEnvironment: "jsdom"`. Nama berkas `*.test.ts(x)`, diletakkan di sebelah modul (`src/lib/foo.ts` ↔ `src/lib/foo.test.ts`) atau di `test/`.
  - **E2E/API** — Cucumber (`tests/features/**/*.feature`, langkah di `tests/features/step_definitions`, helper di `tests/features/support`). Skenario di `Skenario_Pengujian.md`, hasil di `Hasil_Pengujian.md`.
- Route handler yang diuji diberi header `/** @jest-environment node */`.
- Mongo di tes: `jest.mock("@/lib/mongodb")` dengan `src/lib/__mocks__/mongodb.ts`, atau `createFakeDb` dari `test/helpers/fake-mongo.ts` yang mengevaluasi filter/sort/skip/limit sungguhan. Jangan menulis mock yang hanya mencatat panggilan bila hasilnya bisa diperiksa.
- Tes harus memeriksa **hasil** (response body, status, data), bukan detail implementasi (urutan `collection()` dipanggil).
- Wajib menulis tes untuk: fungsi di `src/lib/**` yang menyimpan aturan bisnis, parsing query, dan perubahan status/role.
- Jangan mengandalkan Mongo nyata dari tes. `src/lib/mongodb.ts` melempar error saat impor bila `MONGODB_URI` kosong, jadi tes yang menyentuh route wajib mem-`jest.mock` modul itu atau memakai `test/helpers/fake-mongo.ts`.
- Jalankan tes spesifik dulu: `npx jest src/lib/contract-query.test.ts`. Suite penuh hanya saat menutup pekerjaan.
- Nama `describe`/`it` boleh Bahasa Indonesia dan **harus** menyebut perilaku (`"berakhir hari ini masih berlaku → SEGERA_BERAKHIR"`), bukan `"should work"`.

---

## 14. Lint, typecheck, CI

| Perintah | Arti |
|---|---|
| `npm run dev` | dev server (webpack) |
| `npm run build` | build produksi — **tidak** lint, **tidak** blokir TS error (`ignoreBuildErrors: true`) |
| `npm run lint` | `eslint` seluruh repo (flat config) |
| `npx tsc --noEmit` | satu-satunya cek tipe yang nyata |
| `npm test` | Jest seluruh suite |
| `npx jest <path>` | satu berkas tes |

- Karena build tidak memeriksa tipe dan lint, keduanya dijalankan manual (`npx tsc --noEmit`, `npm run lint`) sebelum menyatakan pekerjaan selesai.
- `eslint.config.mjs` meng-`off` `any` dan `require` hanya untuk `test/**`, `tests/**`, `src/test/**`, `*.test.ts(x)`, `src/lib/__mocks__/**`. Jangan menambah pengecualian baru untuk kode produksi.
- `ponytail/**` di-ignore ESLint; itu folder lokal, bukan bagian aplikasi.
- CI (`.github/workflows/test.yml`) masih memakai `--testPathPattern`, yang **tidak ada lagi di Jest 30** (penggantinya `--testPathPatterns`), sehingga job gagal sebelum menjalankan tes. Jangan menganggap CI hijau sebagai bukti.
- Baseline yang harus diketahui (jangan menambah):

| Cek | Kondisi saat dokumen ini ditulis |
|---|---|
| `npx tsc --noEmit` | 17 error: 16 drift role `"ADMIN SALES"`, 1 export liar di `src/app/validasi-sales/page.tsx` |
| `npm run lint` | 696 masalah: 19 error (`react-hooks/refs` 13, `no-require-imports` 5, `ban-ts-comment` 1), 677 warning |
| `npm test` | 54 suite, 743 tes: 11 suite / 52 tes gagal |
| CI | gagal karena flag Jest yang usang |

Aturan: perubahan yang Anda buat tidak boleh menambah angka di tabel ini. Perbaiki yang Anda sentuh; utang lama yang tidak terkait cukup dicatat.

---

## 15. Git & commit

- Branch kerja: `main`, `staging`, `feature/*`, `chore/*`, `hotfix/*`.
- Format subjek: `prefix: ringkasan` — `feat`, `fix`, `refactor`, `security`, `test`, `chore`, `docs`. Deskripsi boleh Bahasa Indonesia (`security: verifikasi JWT di middleware (jose)`).
- Satu commit = satu niat. Refactor massal (mis. mengganti `client.db("MabelHub")` → `getDbName()`) dipisah dari perubahan perilaku.
- Jangan commit `.env*`, `*.log`, `coverage/`, `.next/`, `*.tsbuildinfo`. Secret hanya di `.env.local`.

---

## 16. Keamanan

- Secret dibaca dari `process.env` dan harus gagal keras bila kosong (`JWT_SECRET`, `MONGODB_URI`, `MONGODB_DB` sudah begitu di `src/lib/mongodb.ts` dan `src/lib/jwt.ts`). Pertahankan pola itu.
- Nilai rahasia tidak boleh masuk respons API (`passwordHash` tidak pernah dikembalikan).
- Cookie sesi httpOnly; jangan membaca/menulis token sesi dari JavaScript klien.
- SSRF: jangan menambahkan endpoint yang mengambil URL dari pengguna lalu mem-`fetch`-nya di server (`/api/download` sudah dihapus karena ini).
- Path traversal: nama berkas dari input tidak boleh dipakai langsung sebagai path tulis.
- Setiap endpoint baru wajib: gate role + validasi input + tidak membocorkan error internal.

---

## 17. Definition of Done

Sebuah perubahan selesai bila semua tercentang:

- [ ] Perilaku yang diminta berjalan, termasuk kasus batas yang disebut di permintaan (input kosong, nilai > batas, tanggal lewat, akses role salah).
- [ ] `npx tsc --noEmit`: tidak ada error baru.
- [ ] `npm run lint` pada berkas yang disentuh: tidak ada error baru.
- [ ] Tes yang relevan lulus (`npx jest <path>`); tes lama yang rusak karena perubahan ini diperbarui, bukan dihapus.
- [ ] Tidak ada `any`, `alert()`, salinan helper, atau nama DB hardcode baru.
- [ ] Tidak ada kode mati/temporary script yang tertinggal.
- [ ] Komentar hanya menjelaskan **mengapa**, dalam Bahasa Indonesia, satu-dua baris.

---

## 18. Utang teknis yang diketahui (jangan diperluas)

| Utang | Bukti |
|---|---|
| Role `"ADMIN SALES"` vs `ADMIN_SALES` | 16 error `tsc` di `auth-server.ts`, `menu.ts`, `e-procurement`, `plan-activity`, `tracking-*`, `sidebar.tsx` |
| `page.tsx` mengekspor selain komponen halaman | `src/app/validasi-sales/page.tsx` mengekspor `SelectInput` → error `TS2344`; komponen pindah ke `src/components/` |
| Helper duplikat | `cn` 14×, `getPageWindow` 10×, `formatBulan` 7× |
| `alert()` sebagai feedback | 151 pemakaian di `page.tsx` |
| Route tanpa gate eksplisit | 43 dari 96 `route.ts` (sebagian sah: `/api/auth/*`) |
| `next.config.mjs` mematikan cek tipe di build | `typescript.ignoreBuildErrors: true` |
| CI Jest flag usang | `.github/workflows/test.yml` → `--testPathPattern` |
| `.github/copilot-instructions.md` menyebut `src/lib/utils.ts` dan `src/lib/api-helpers.ts` berisi `getPageWindow`/`formatBulan` — berkasnya tidak ada | `src/lib/utils.test.ts` menyalin helper ke dalam tes |
| 11 suite tes gagal | lihat §14 |
