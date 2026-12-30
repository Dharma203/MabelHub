/**
 * Usulan Sales: surat penawaran yang disusun Sales, disimpan di `eproc_requests.usulanSales`.
 * Murni (tanpa I/O) agar dipakai API, halaman, dan penyusun PDF.
 */
import { MAX_PAGE_SIZE, MAX_SEARCH_LENGTH, escapeRegex } from "@/lib/contract-query";
import { rolesFor } from "@/lib/permissions";
import { CATALOG_PHOTO_PATH, catalogPhotoUrl } from "@/lib/katalog-photos";
import { QUOTATION_COMPANIES, findQuotationCompany, type QuotationCompany, type QuotationItem, type QuotationLine } from "@/lib/quotation";
import { catalogCategoryFor, type Role } from "@/lib/roles";
import { segmentForKlpd } from "@/lib/sales-segment";

export const PROPOSAL_ROLES: readonly Role[] = rolesFor("proposal.manage");

/** Dokumen eproc_requests yang lahir dari halaman usulan; tidak masuk antrean Admin. */
export const SALES_PROPOSAL_SOURCE = "SALES_PROPOSAL";
export const EXCLUDE_SALES_PROPOSAL = { source: { $ne: SALES_PROPOSAL_SOURCE } };

const SORT_FIELDS = {
  requestId: "requestId",
  pemohon: "usulanSales.pemohon",
  perusahaan: "usulanSales.perusahaan",
  sales: "usulanSales.sales.fullName",
  updatedAt: "usulanSales.updatedAt",
} as const;
/** `total` tidak tersimpan di dokumen, jadi tidak punya field Mongo. */
export type ProposalSortKey = keyof typeof SORT_FIELDS | "total";

const SEARCH_FIELDS = ["requestId", "usulanSales.noSurat", "usulanSales.pemohon", "usulanSales.sales.fullName"];

/** Nama parameter filter multi-pilih dan field yang disaringnya. */
const MULTI_FILTERS = {
  perusahaan: SORT_FIELDS.perusahaan,
  pemohon: SORT_FIELDS.pemohon,
  sales: SORT_FIELDS.sales,
};

/** Parameter URL daftar usulan menjadi filter, urutan, dan paginasi Mongo. */
export function parseProposalListQuery(params: URLSearchParams) {
  const clauses: Record<string, unknown>[] = [{ usulanSales: { $exists: true } }];
  const q = (params.get("q") ?? "").trim().slice(0, MAX_SEARCH_LENGTH);
  if (q) clauses.push({ $or: SEARCH_FIELDS.map((f) => ({ [f]: { $regex: escapeRegex(q), $options: "i" } })) });
  // Parameter diulang per nilai (bukan digabung koma) karena nama pemohon bisa memuat koma.
  for (const [name, field] of Object.entries(MULTI_FILTERS)) {
    const values = params.getAll(name).filter(Boolean).slice(0, 50);
    if (values.length) clauses.push({ [field]: { $in: values } });
  }

  const requested = params.get("sort") ?? "";
  const dir: 1 | -1 = params.get("dir") === "asc" ? 1 : -1;
  const key = Object.hasOwn(SORT_FIELDS, requested) ? (requested as keyof typeof SORT_FIELDS) : "updatedAt";
  const sort: Record<string, 1 | -1> = { [SORT_FIELDS[key]]: dir };
  // Pemecah seri agar paginasi stabil.
  if (key !== "requestId") sort.requestId = 1;

  return {
    filter: { $and: clauses } as Record<string, unknown>,
    sort,
    totalDir: requested === "total" ? dir : null,
    page: Math.max(1, Math.floor(Number(params.get("page"))) || 1),
    pageSize: Math.min(MAX_PAGE_SIZE, Math.max(1, Math.floor(Number(params.get("pageSize"))) || 25)),
  };
}

/** `ring` hanya ada untuk segmen yang punya padanan Status Ring pada request. */
export type ProposalSegment = { key: string; code: string; ring?: string };

export const PROPOSAL_SEGMENTS: readonly ProposalSegment[] = [
  { key: "B2G-R1", code: "BG1", ring: "RING 1" },
  { key: "B2G-R2", code: "BG2", ring: "RING 2" },
  { key: "B2G-R3", code: "BG3", ring: "RING 3" },
  { key: "B2B", code: "BB4", ring: "RING 4" },
  { key: "B2C", code: "BC5" },
  { key: "C2C", code: "CC6" },
  { key: "C2B", code: "CB7" },
];

// Isi dropdown di bawah masih sementara: sumber aslinya sheet "Helper" di spreadsheet lama.
export const PROPOSAL_UOMS: readonly string[] = [
  "Unit", "Pcs", "Buah", "Set", "Paket", "Lot", "Ls", "Pasang", "Titik", "Meter", "M2", "M3",
  "Lembar", "Batang", "Roll", "Box", "Dus", "Kg", "Liter", "Lisensi", "Orang", "Hari", "Bulan", "Tahun",
];

export const STOCK_STATUSES = ["Ready", "Limited", "Indent", "Unavailable"] as const;
export type StockStatus = (typeof STOCK_STATUSES)[number];

const isStockStatus = (v: string): v is StockStatus => (STOCK_STATUSES as readonly string[]).includes(v);

/** Pilihan cepat lama indent; di luar ini diisi lewat "Custom". */
export const INDENT_DAYS: readonly number[] = [7, 14, 21, 30, 45, 60, 90];

export const OFFER_OPTIONS = [
  { value: "utama", label: "Penawaran Produk Utama" },
  { value: "alternatif", label: "Penawaran Produk Alternatif" },
] as const;

export type TermGroup = { category: string; terms: { text: string; isDefault: boolean }[] };

const on = (text: string) => ({ text, isDefault: true });
const off = (text: string) => ({ text, isDefault: false });

export const PROPOSAL_TERM_GROUPS: readonly TermGroup[] = [
  {
    category: "Masa Berlaku",
    terms: [
      off("Penawaran berlaku 7 hari sejak tanggal penawaran"),
      on("Penawaran berlaku 14 hari sejak tanggal penawaran"),
      off("Penawaran berlaku 30 hari sejak tanggal penawaran"),
    ],
  },
  {
    category: "Pembayaran",
    terms: [
      off("Pembayaran 100% di muka sebelum pengiriman"),
      off("Pembayaran 50% DP, 50% sebelum pengiriman"),
      off("Pembayaran 30% DP, 70% sebelum pengiriman"),
      off("Pembayaran 50% DP, 40% sebelum pengiriman, 10% setelah instalasi selesai"),
    ],
  },
  {
    category: "Pengiriman",
    terms: [
      off("Harga belum termasuk ongkos kirim"),
      off("Harga sudah termasuk ongkos kirim"),
      on("Estimasi pengiriman mengikuti status stok barang"),
    ],
  },
  {
    category: "Instalasi",
    terms: [
      off("Harga belum termasuk instalasi"),
      off("Harga sudah termasuk instalasi"),
      off("Harga sudah termasuk instalasi standar"),
    ],
  },
  {
    category: "Pajak",
    terms: [
      off("Harga belum termasuk PPN"),
      on("Harga sudah termasuk PPN"),
    ],
  },
  {
    category: "Garansi",
    terms: [
      off("Garansi produk 1 Tahun"),
      off("Garansi produk 2 Tahun"),
      off("Garansi mengikuti ketentuan pabrikan"),
    ],
  },
  {
    category: "Maintenance",
    terms: [
      off("Free maintenance 1 Tahun"),
      off("Free maintenance 2 Tahun"),
      off("Free maintenance sesuai paket penawaran"),
    ],
  },
  {
    category: "Lainnya",
    terms: [
      off("Harga dapat berubah apabila terjadi perubahan spesifikasi"),
      off("Keterlambatan akibat force majeure di luar tanggung jawab penjual"),
      off("Penawaran ini bukan merupakan Purchase Order (PO)"),
      on("Harga dan ketersediaan stok dapat berubah sewaktu-waktu"),
    ],
  },
];

export function defaultTerms(): string[] {
  return PROPOSAL_TERM_GROUPS.flatMap((g) => g.terms.filter((t) => t.isDefault).map((t) => t.text));
}

export const PRICE_MODES = [
  { value: "srp", label: "SRP" },
  { value: "partner", label: "Harga Partner" },
  { value: "b2c", label: "Harga B2C" },
];

export type PriceMode = "srp" | "partner" | "b2c";

export function parsePriceMode(value: unknown): PriceMode {
  return value === "partner" || value === "b2c" ? value : "srp";
}

/** Mode harga mengikuti segmen: B2B = Harga Partner, B2C = Harga B2C, selain itu (B2G) = SRP. */
export function modeForSegment(segmen: string): PriceMode {
  if (segmen === "B2B") return "partner";
  if (segmen === "B2C") return "b2c";
  return "srp";
}
export type ImagePlacement = "lampiran" | "inline" | "";

/**
 * Gambar produk. Gambar baru ada di storage (S3): `url` penyaji aplikasi, ditambah key objectnya.
 * `token` hanya ada pada kiriman klien untuk gambar yang baru diunggah.
 * Usulan lama menyimpan path disk di `url` tanpa key.
 */
export type ProposalAttachment = {
  url: string;
  caption: string;
  fotoKey?: string;
  thumbKey?: string;
  token?: string;
};

/** Alamat penyaji gambar usulan; mengecek hak akses lalu mengarahkan ke signed URL. */
export function proposalPhotoUrl(requestId: string, fotoKey: string, size: "full" | "thumb" = "full"): string {
  const query = new URLSearchParams({ key: fotoKey, size });
  return `/api/e-procurement/proposals/${encodeURIComponent(requestId)}/photo?${query}`;
}

/** Penyaji aplikasi yang mengenal `size` dan `proxy`: gambar usulan, request (sebelum disimpan), dan katalog. */
const isStoragePhotoUrl = (url: string) =>
  ["/api/e-procurement/proposals/", "/api/e-procurement/requests/", `${CATALOG_PHOTO_PATH}?`].some((p) => url.startsWith(p));

/** Thumbnail untuk gambar di storage; gambar lain dipakai apa adanya. */
export function attachmentThumbUrl(url: string): string {
  return isStoragePhotoUrl(url) ? url.replace("size=full", "size=thumb") : url;
}

/** Penyaji yang meneruskan byte gambar, supaya PDF tidak terkena CORS bucket. */
export function attachmentPdfUrl(url: string): string {
  return isStoragePhotoUrl(url) ? `${url}&proxy=1` : url;
}

export type ProposalItem = {
  id: string;
  /** Asal dari items[] request. */
  sourceItemId?: string;
  /** Kategori, sub-kategori, dan link e-commerce diisi dari SPH Mandiri (QMS); `link` adalah link produk tayang. */
  kategori?: string;
  subKategori?: string;
  linkEcom?: string;
  /** Asal dari katalog_produk. */
  produkId?: string;
  isManual: boolean;
  nama: string;
  spesifikasi: string;
  tkdn: string;
  link: string;
  qty: number;
  uom: string;
  statusStok: StockStatus | "";
  indentHari: number | "";
  opsi: "utama" | "alternatif";
  hargaTayang: number | "";
  /** Harga penawaran final per satuan. */
  harga: number;
  lampiran: ProposalAttachment[];
  /** Foto produk katalog; diisi server dari katalog, bukan dari klien, dan tidak ikut ke PDF. */
  foto?: ProposalAttachment;
};

export type ProposalInput = {
  salesUserId: string;
  noSuratManual: string;
  /** yyyy-mm-dd */
  tanggalSurat: string;
  perusahaan: QuotationCompany["key"];
  segmen: string;
  pemohon: string;
  lokasi: string;
  modeHarga: PriceMode;
  showTkdn: boolean;
  showLink: boolean;
  showHargaTayang: boolean;
  showTotal: boolean;
  lokasiGambar: ImagePlacement;
  kolomLampiran: 1 | 2 | 3;
  terms: string[];
  items: ProposalItem[];
};

type Actor = { userId: string; fullName: string };

export type SalesProposal = Omit<ProposalInput, "salesUserId" | "noSuratManual"> & {
  noSurat: string;
  /** `role` kosong pada usulan lama. */
  sales: Actor & { role?: string };
  revisi: number;
  createdBy: Actor;
  createdAt: Date;
  updatedAt: Date;
};

const UPLOADED_IMAGE = /^\/api\/uploads\/e-procurement\/[a-z0-9_-]+\.(?:jpe?g|png|webp)$/i;
const MAX_ITEMS = 100;
const MAX_ATTACHMENTS = 20;

const text = (v: unknown) => String(v ?? "").trim();
const record = (v: unknown): Record<string, unknown> =>
  v && typeof v === "object" ? (v as Record<string, unknown>) : {};

type Parsed<T> = { ok: true; value: T } | { ok: false; error: string };
const fail = (error: string) => ({ ok: false as const, error });

function parseItem(input: unknown, index: number): Parsed<ProposalItem> {
  const raw = record(input);
  const nama = text(raw.nama);
  const label = nama ? `Produk "${nama}"` : `Produk ke-${index + 1}`;
  if (!nama) return fail(`${label}: nama wajib diisi.`);

  const qty = Number(raw.qty);
  if (!Number.isInteger(qty) || qty <= 0) return fail(`${label}: jumlah harus lebih dari 0.`);
  const harga = Number(raw.harga);
  if (!Number.isFinite(harga) || harga <= 0) return fail(`${label}: harga penawaran wajib diisi.`);
  const uom = text(raw.uom);
  if (!uom) return fail(`${label}: satuan wajib dipilih.`);

  const statusStok = text(raw.statusStok);
  if (!isStockStatus(statusStok)) return fail(`${label}: status stok wajib dipilih.`);
  const indentHari = Number(raw.indentHari);
  if (statusStok === "Indent" && !(indentHari > 0)) return fail(`${label}: lama indent (hari) wajib diisi.`);

  const lampiran: ProposalAttachment[] = [];
  for (const entry of Array.isArray(raw.lampiran) ? raw.lampiran : []) {
    const { url, caption, fotoKey, thumbKey, token } = record(entry);
    const value = text(url);
    const full = text(fotoKey);
    const thumb = text(thumbKey);
    if (full || thumb) {
      if (!full || !thumb) return fail(`${label}: gambar tidak valid, unggah ulang.`);
      lampiran.push({ url: value, caption: text(caption), fotoKey: full, thumbKey: thumb, ...(text(token) ? { token: text(token) } : {}) });
    } else if (UPLOADED_IMAGE.test(value) || value.startsWith(`${CATALOG_PHOTO_PATH}?`)) {
      lampiran.push({ url: value, caption: text(caption) });
    } else {
      return fail(`${label}: gambar harus JPG, PNG, atau WebP maksimal 2 MB.`);
    }
  }

  const hargaTayang = Number(raw.hargaTayang);
  const produkId = text(raw.produkId);
  const sourceItemId = text(raw.sourceItemId);
  return {
    ok: true,
    value: {
      id: text(raw.id) || `item-${index + 1}`,
      ...(sourceItemId ? { sourceItemId } : {}),
      ...(text(raw.kategori) ? { kategori: text(raw.kategori) } : {}),
      ...(text(raw.subKategori) ? { subKategori: text(raw.subKategori) } : {}),
      ...(text(raw.linkEcom) ? { linkEcom: text(raw.linkEcom) } : {}),
      ...(produkId ? { produkId } : {}),
      isManual: !produkId,
      nama,
      spesifikasi: text(raw.spesifikasi),
      tkdn: text(raw.tkdn),
      link: text(raw.link),
      qty,
      uom,
      statusStok,
      indentHari: statusStok === "Indent" ? indentHari : "",
      opsi: raw.opsi === "alternatif" ? "alternatif" : "utama",
      hargaTayang: hargaTayang > 0 ? hargaTayang : "",
      harga,
      lampiran,
    },
  };
}

type FieldErrors = Record<string, string>;

/** Pesan salah/kosong per kolom form usulan; aturannya mengikuti `parseProposalInput`. */
export function proposalFieldErrors(draft: {
  perusahaan: string;
  segmen: string;
  pemohon: string;
  tanggalSurat: string;
  lokasiGambar: string;
  items: readonly Pick<ProposalItem, "id" | "nama" | "qty" | "harga" | "uom" | "statusStok" | "indentHari" | "lampiran">[];
}) {
  const check = (rules: [string, unknown, string][]): FieldErrors =>
    Object.fromEntries(rules.filter(([, ok]) => !ok).map(([field, , message]) => [field, message]));
  const attached = draft.items.some((it) => it.lampiran.length > 0);
  return {
    header: check([
      ["perusahaan", draft.perusahaan, "Pilih bendera / perusahaan penerbit."],
      ["segmen", draft.segmen, "Pilih segmen."],
      ["pemohon", draft.pemohon.trim(), "Nama pemohon wajib diisi."],
      ["tanggalSurat", draft.tanggalSurat, "Tanggal surat wajib diisi."],
      ["lokasiGambar", !attached || draft.lokasiGambar, "Pilih lokasi gambar."],
    ]),
    items: Object.fromEntries(
      draft.items.map((it) => [
        it.id,
        check([
          ["nama", it.nama.trim(), "Nama produk wajib diisi."],
          ["qty", Number.isInteger(it.qty) && it.qty > 0, "Jumlah harus lebih dari 0."],
          ["harga", it.harga > 0, "Harga final wajib diisi."],
          ["uom", it.uom, "Pilih satuan."],
          ["statusStok", it.statusStok, "Pilih status stok."],
          ["indentHari", it.statusStok !== "Indent" || Number(it.indentHari) > 0, "Lama indent wajib diisi."],
        ]),
      ]),
    ) as Record<string, FieldErrors>,
  };
}

/** Validasi + normalisasi body dari klien. */
export function parseProposalInput(input: unknown): Parsed<ProposalInput> {
  const raw = record(input);

  const company = QUOTATION_COMPANIES.find((c) => c.key === raw.perusahaan);
  if (!company) return fail("Perusahaan penerbit surat wajib dipilih.");
  const segmen = text(raw.segmen);
  if (!PROPOSAL_SEGMENTS.some((s) => s.key === segmen)) return fail("Segmen wajib dipilih.");
  const pemohon = text(raw.pemohon);
  if (!pemohon) return fail("Nama pemohon (entity) wajib diisi.");
  const tanggalSurat = text(raw.tanggalSurat);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(tanggalSurat) || Number.isNaN(Date.parse(tanggalSurat))) {
    return fail("Tanggal surat tidak valid.");
  }

  const rawItems = Array.isArray(raw.items) ? raw.items : [];
  if (rawItems.length === 0) return fail("Pilih minimal 1 produk.");
  if (rawItems.length > MAX_ITEMS) return fail(`Maksimal ${MAX_ITEMS} produk per usulan.`);
  const items: ProposalItem[] = [];
  for (const [index, rawItem] of rawItems.entries()) {
    const parsed = parseItem(rawItem, index);
    if (!parsed.ok) return parsed;
    items.push(parsed.value);
  }

  const attachments = items.reduce((sum, it) => sum + it.lampiran.length, 0);
  if (attachments > MAX_ATTACHMENTS) return fail(`Maksimal ${MAX_ATTACHMENTS} gambar per usulan.`);
  const lokasiGambar: ImagePlacement =
    raw.lokasiGambar === "inline" || raw.lokasiGambar === "lampiran" ? raw.lokasiGambar : "";
  if (attachments > 0 && !lokasiGambar) return fail("Lokasi gambar wajib dipilih karena ada gambar yang dilampirkan.");

  const columns = Number(raw.kolomLampiran);
  return {
    ok: true,
    value: {
      salesUserId: text(raw.salesUserId),
      noSuratManual: text(raw.noSuratManual),
      tanggalSurat,
      perusahaan: company.key,
      segmen,
      pemohon,
      lokasi: text(raw.lokasi),
      modeHarga: parsePriceMode(raw.modeHarga),
      showTkdn: raw.showTkdn !== false,
      showLink: raw.showLink !== false,
      showHargaTayang: raw.showHargaTayang !== false,
      showTotal: raw.showTotal !== false,
      lokasiGambar,
      kolomLampiran: columns === 2 || columns === 3 ? columns : 1,
      terms: (Array.isArray(raw.terms) ? raw.terms : []).map(text).filter(Boolean),
      items,
    },
  };
}

/** Harga dan link produk katalog yang mempengaruhi isian usulan. */
export type CatalogInfo = { srp: number; partner: number; b2c: number; linkMabel: string; linkArdit: string };

export function toCatalogInfo(product: object): CatalogInfo {
  const p = record(product);
  return {
    srp: Number(p.hargaProduk) || 0,
    partner: Number(p.hargaPartner) || 0,
    b2c: Number(p.hargaB2C) || 0,
    linkMabel: text(p.linkMabel),
    linkArdit: text(p.linkArdit),
  };
}

export function catalogPrice(info: CatalogInfo, mode: PriceMode): number {
  // Harga mode yang belum diisi memakai SRP.
  if (mode === "partner" && info.partner > 0) return info.partner;
  if (mode === "b2c" && info.b2c > 0) return info.b2c;
  return info.srp;
}

/** Ardit memakai link Ardit, perusahaan lain link Mabel; yang kosong diisi link satunya. */
export function catalogLink(info: CatalogInfo, perusahaan: string): string {
  return perusahaan === "ardit" ? info.linkArdit || info.linkMabel : info.linkMabel || info.linkArdit;
}

/** Dokumen katalog_produk dari produk manual; data yang tidak ada di usulan diisi nilai bawaan form katalog. */
export function toCatalogProduct(item: ProposalItem, perusahaan: string, createdBy: Actor, now: Date) {
  const price = item.hargaTayang || item.harga;
  return {
    namaProduk: item.nama,
    spesifikasiProduk: item.spesifikasi || item.nama,
    kategori: catalogCategoryFor(item.kategori || "Umum", item.nama),
    subKategori: item.subKategori || "",
    merek: "Tanpa Merek",
    jenisProduk: "Barang",
    hargaProduk: price,
    hargaModal: 0,
    hargaPartner: 0,
    pajak: "PPN",
    persenPajak: 0,
    hargaSetelahPajak: price,
    linkMabel: perusahaan === "ardit" ? "" : item.link,
    linkArdit: perusahaan === "ardit" ? item.link : "",
    tkdnBmp: parseFloat(item.tkdn) || 0,
    satuanProduk: item.uom,
    isPreOrder: item.statusStok === "Indent",
    durasiPreOrder: Number(item.indentHari) || 0,
    statusPreOrder: item.statusStok === "Indent" ? `Pre Order ${item.indentHari} Hari` : "Ready Stock",
    minimumPembelian: 1,
    jumlahStok: 0,
    riwayatStok: [],
    terjual: 0,
    jenisLabel: "PDN",
    jenisPenyedia: "UMKK",
    namaPenyedia: "MabelHub Store",
    lokasiPenyedia: "-",
    dikirimDari: "-",
    sku: `SLS-${now.getTime().toString(36)}-${item.id.slice(-4)}`.toUpperCase(),
    // Gambar di storage didaftarkan lewat key-nya agar disajikan penyaji katalog.
    fotoUtama: item.lampiran[0]?.fotoKey ? catalogPhotoUrl(item.lampiran[0].fotoKey) : (item.lampiran[0]?.url ?? ""),
    fotoLainnya: item.lampiran.slice(1).map((l) => (l.fotoKey ? catalogPhotoUrl(l.fotoKey) : l.url)),
    fotoKeys: item.lampiran.flatMap((l) => (l.fotoKey && l.thumbKey ? [{ fotoKey: l.fotoKey, thumbKey: l.thumbKey }] : [])),
    statusDraf: false,
    sumber: SALES_PROPOSAL_SOURCE,
    createdBy,
    createdAt: now.toISOString(),
  };
}

/** Diskon maksimal produk katalog (main product) di SPH Mandiri; produk manual tanpa batas. */
export const MAX_CATALOG_DISCOUNT = 35;

/** Harga setelah diskon persen dari harga dasar, dibulatkan ke rupiah. */
export function priceAfterDiscount(base: number, discountPercent: number): number {
  return Math.round(base * (1 - discountPercent / 100));
}

/**
 * Diskon maksimal (persen, 2 desimal) agar harga tetap >= Harga Partner. Tanpa harga partner
 * tidak ada batas dari lantai harga.
 */
export function maxDiscountAboveFloor(base: number, partner: number): number {
  if (base <= 0 || partner <= 0) return 100;
  return Math.max(0, Math.floor(Math.round((1 - partner / base) * 1e8) / 1e4) / 100);
}

/** Pesan error bila ada barang katalog yang ditawarkan di bawah harga partner. */
export function belowPartnerPrice(
  items: readonly Pick<ProposalItem, "produkId" | "nama" | "harga">[],
  partnerPrices: ReadonlyMap<string, number>,
): string | null {
  for (const item of items) {
    const floor = item.produkId ? (partnerPrices.get(item.produkId) ?? 0) : 0;
    if (item.harga < floor) {
      return `Harga "${item.nama}" tidak boleh di bawah Harga Partner (Rp ${floor.toLocaleString("id-ID")}).`;
    }
  }
  return null;
}

export function emptyItem(id: string): ProposalItem {
  return {
    id,
    isManual: true,
    nama: "",
    spesifikasi: "",
    tkdn: "",
    link: "",
    qty: 1,
    uom: "",
    statusStok: "",
    indentHari: "",
    opsi: "utama",
    hargaTayang: "",
    harga: 0,
    lampiran: [],
  };
}

type RequestItem = {
  id?: string;
  merek?: string;
  subKategori?: string;
  spesifikasi?: string;
  qty?: number | string;
  hargaTayang?: number | string;
  fotoId?: string;
  linkInaproc?: string;
  linkEcom?: string;
  tayangInaprocAdmin?: string;
  statusBarangAdmin?: string;
};

/** Isi awal keranjang dari barang yang diminta; barang qty 0 atau Cancel dilewati. */
export function prefillFromRequest(
  items: readonly RequestItem[],
  attachmentOf: (item: RequestItem) => ProposalAttachment | undefined = () => undefined,
): ProposalItem[] {
  return items
    .filter((it) => Number(it.qty) > 0 && text(it.statusBarangAdmin).toLowerCase() !== "cancel")
    .map((it, index) => {
      const tayang = text(it.tayangInaprocAdmin).toLowerCase() === "ya";
      const attachment = attachmentOf(it);
      return {
        ...emptyItem(`req-${it.id || index + 1}`),
        ...(attachment ? { lampiran: [attachment] } : {}),
        ...(it.id ? { sourceItemId: it.id } : {}),
        nama: text(it.merek) || text(it.subKategori),
        spesifikasi: text(it.spesifikasi),
        qty: Number(it.qty),
        harga: Number(it.hargaTayang) || 0,
        // Link Inaproc dan harga tayang hanya dipakai bila barang sudah tayang di Inaproc.
        link: (tayang && text(it.linkInaproc)) || "",
        ...(text(it.linkEcom) ? { linkEcom: text(it.linkEcom) } : {}),
        hargaTayang: tayang && Number(it.hargaTayang) > 0 ? Number(it.hargaTayang) : "",
      };
    });
}

/** Foto katalog yang belum ada di lampiran; yang sudah dilampirkan tidak ditampilkan dua kali. */
export function extraCatalogPhoto({ foto, lampiran }: Pick<ProposalItem, "foto" | "lampiran">) {
  const attached = lampiran.some((l) => l.url === foto?.url || (!!foto?.fotoKey && l.fotoKey === foto.fotoKey));
  return attached ? undefined : foto;
}

/**
 * Bendera dan segmen usulan dari header request; "" bila belum bisa ditentukan.
 * KLPD pemerintah tanpa Status Ring tidak bisa dipilihkan (R1/R2/R3 tidak diketahui).
 */
export function proposalHeaderFromRequest(doc: { bendera?: string; statusRing?: string; segmen?: string; klpd?: string }) {
  const bySegment = PROPOSAL_SEGMENTS.find((s) => (s.ring && s.ring === doc.statusRing) || s.key === doc.segmen);
  const byKlpd = segmentForKlpd(doc.klpd ?? "");
  return {
    perusahaan: findQuotationCompany(doc.bendera ?? "")?.key ?? "",
    segmen: bySegment?.key ?? PROPOSAL_SEGMENTS.find((s) => s.key === byKlpd)?.key ?? "",
  };
}

/** Barang usulan sebagai bahan surat penawaran (SPH): hanya penawaran utama, penyedianya perusahaan penerbit. */
export function proposalQuotationItems(proposal: SalesProposal): QuotationItem[] {
  return proposal.items
    .filter((it) => it.opsi === "utama")
    .map((it) => {
      const { unit, status, tkdn, link, listPrice } = toQuotationLine(it, proposal);
      return {
        merek: it.nama,
        spesifikasi: it.spesifikasi,
        qty: it.qty,
        hargaPenawaran: it.harga,
        statusBarangAdmin: "Done",
        perusahaanAdminItem: proposal.perusahaan,
        extra: { unit, status, tkdn, link, listPrice },
      };
    });
}

/** Bahan SPH sebuah request: usulan sales murni memakai barang usulannya, selebihnya items request. */
export function quotationItemsOf(request: object): QuotationItem[] {
  const doc = request as { source?: unknown; usulanSales?: SalesProposal | null; items?: unknown };
  if (doc.source === SALES_PROPOSAL_SOURCE && doc.usulanSales) return proposalQuotationItems(doc.usulanSales);
  return Array.isArray(doc.items) ? doc.items : [];
}

/** Hanya penawaran utama yang dijumlahkan; alternatif sekadar pilihan. */
export function proposalTotal(items: readonly Pick<ProposalItem, "opsi" | "harga" | "qty">[]): number {
  return items.reduce((sum, it) => (it.opsi === "utama" ? sum + it.harga * it.qty : sum), 0);
}

export function stockLabel(item: Pick<ProposalItem, "statusStok" | "indentHari">): string {
  if (item.statusStok === "Indent") return `Indent ±${item.indentHari} Hari Kerja`;
  return item.statusStok || "-";
}

export function toQuotationLine(item: ProposalItem, options: Pick<ProposalInput, "showTkdn" | "showLink" | "showHargaTayang">): QuotationLine {
  return {
    name: item.nama,
    spec: item.spesifikasi,
    qty: item.qty,
    price: item.harga,
    subtotal: item.harga * item.qty,
    unit: item.uom,
    status: stockLabel(item),
    tkdn: options.showTkdn && item.tkdn !== "-" ? item.tkdn : "",
    link: options.showLink && item.link !== "-" ? item.link : "",
    listPrice: options.showHargaTayang && item.hargaTayang !== "" ? item.hargaTayang : 0,
  };
}

const rupiah = (n: number) => `Rp ${n.toLocaleString("id-ID")}`;

/** Ringkasan perubahan untuk riwayat request. */
export function describeRevision(before: SalesProposal, after: SalesProposal): string[] {
  const changes: string[] = [];
  for (const [label, key] of [
    ["Perusahaan", "perusahaan"],
    ["Segmen", "segmen"],
    ["Pemohon", "pemohon"],
    ["Lokasi", "lokasi"],
    ["Tanggal surat", "tanggalSurat"],
  ] as const) {
    if (before[key] !== after[key]) changes.push(`${label}: ${before[key] || "-"} -> ${after[key] || "-"}`);
  }

  for (const [label, key] of [
    ["Mode harga", "modeHarga"],
    ["Tampilkan TKDN+BMP", "showTkdn"],
    ["Tampilkan link produk", "showLink"],
    ["Tampilkan harga tayang", "showHargaTayang"],
  ] as const) {
    if (before[key] !== after[key]) changes.push(`${label}: ${before[key]} -> ${after[key]}`);
  }

  const previous = new Map(before.items.map((it) => [it.id, it]));
  for (const item of after.items) {
    const old = previous.get(item.id);
    previous.delete(item.id);
    if (!old) {
      changes.push(`Tambah ${item.nama}`);
      continue;
    }
    if (old.qty !== item.qty) changes.push(`${item.nama}: qty ${old.qty} -> ${item.qty}`);
    if (old.harga !== item.harga) changes.push(`${item.nama}: harga ${rupiah(old.harga)} -> ${rupiah(item.harga)}`);
    if (stockLabel(old) !== stockLabel(item)) changes.push(`${item.nama}: status ${stockLabel(old)} -> ${stockLabel(item)}`);
  }
  for (const removed of previous.values()) changes.push(`Hapus ${removed.nama}`);
  return changes;
}
