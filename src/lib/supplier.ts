/**
 * Aturan murni modul Supplier: bentuk data, normalisasi input, dan filter daftar.
 * Dipakai route API dan parser Excel supaya tabel, detail, dan impor memakai
 * aturan yang sama.
 */
import { escapeRegex } from "./contract-query";

export const SUPPLIER_COLLECTION = "supplier";
export const SUPPLIER_DEFAULT_PAGE_SIZE = 25;
export const SUPPLIER_MAX_PAGE_SIZE = 100;
export const SUPPLIER_MAX_IMPORT_ROWS = 1000;

/** Pilihan kategori vendor. */
export const SUPPLIER_KATEGORI = ["ELEKTRONIK", "MEUBELAIR", "MAIN PRODUCT", "LAINNYA"] as const;

/** Kategori vendor yang paling dekat dengan kategori barang di request (kosong bila tidak ada yang cocok). */
export function supplierKategoriFor(itemCategory: string | null | undefined): string {
  const c = (itemCategory ?? "").toUpperCase();
  if (c.startsWith("ELEKTRONIK")) return "ELEKTRONIK";
  if (c.startsWith("MEUBELAIR")) return "MEUBELAIR";
  if (c.startsWith("MAIN_PRODUCT")) return "MAIN PRODUCT";
  return c.startsWith("LAINNYA") ? "LAINNYA" : "";
}

/** Pilihan dropdown Sumber Vendor; nilai lama di luar daftar tetap dipertahankan. */
export const SUPPLIER_SUMBER = [
  "Tokopedia", "Shopee", "Lazada", "Blibli", "Bukalapak", "TikTok Shop", "Alibaba", "Amazon", "Partner", "Lainnya",
] as const;

export type SupplierUserRef = { _id: string; name: string };

export type SupplierFields = {
  perusahaan: string;
  name: string;
  tahun: string;
  sumber: string | null;
  link_sumber: string | null;
  kategori: string | null;
  pic_name: string | null;
  no_telepon: string | null;
  alamat: string | null;
  is_top: boolean;
  tahun_top: string | null;
};

export type SupplierDoc = SupplierFields & {
  created_at: Date;
  created_by: SupplierUserRef;
  updated_at: Date;
  updated_by: SupplierUserRef;
  deleted_at: Date | null;
  deleted_by: SupplierUserRef | null;
};

export const SUPPLIER_SORT_KEYS = ["perusahaan", "name", "tahun", "sumber", "pic_name", "created_at", "updated_at"] as const;
export type SupplierSortKey = (typeof SUPPLIER_SORT_KEYS)[number];

export type SupplierListQuery = {
  q: string;
  perusahaan: string;
  sort: SupplierSortKey;
  dir: "asc" | "desc";
  page: number;
  pageSize: number;
};

/** Jejak pengguna yang disimpan di created_by/updated_by/deleted_by. */
export function supplierActor(session: {
  userId: string;
  fullName?: string;
  username?: string;
}): SupplierUserRef {
  return {
    _id: session.userId,
    name: session.fullName || session.username || "Unknown",
  };
}

export function isDuplicateKeyError(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    error.code === 11000
  );
}

function toText(value: unknown): string {
  if (typeof value === "string") return value.trim();
  if (value === null || value === undefined) return "";
  return String(value).trim();
}

function toNullableText(value: unknown): string | null {
  const text = toText(value);
  return text === "" ? null : text;
}

/** Nilai "Ya"/"Tidak", true/false, dan 1/0 diterima dari form maupun Excel. */
export function parseIsTop(value: unknown): boolean {
  if (typeof value === "boolean") return value;
  if (typeof value === "number") return value === 1;
  const text = toText(value).toLowerCase();
  return ["ya", "yes", "y", "true", "1", "top", "sudah"].includes(text);
}

/** Bentuk baku satu supplier; `errors` berisi pesan siap tampil ke pengguna. */
export function normalizeSupplierInput(input: unknown): {
  fields: SupplierFields;
  errors: string[];
} {
  const raw = (
    input && typeof input === "object" ? input : {}
  ) as Record<string, unknown>;

  const perusahaan = toText(raw.perusahaan);
  const name = toText(raw.name);
  const tahun = toText(raw.tahun);
  const isTop = parseIsTop(raw.is_top);
  const kategori = toText(raw.kategori).toUpperCase();

  const linkSumber = toNullableText(raw.link_sumber);

  const errors: string[] = [];
  if (linkSumber && !/^https?:\/\/\S+$/i.test(linkSumber)) errors.push("Link Sumber harus diawali http:// atau https://");
  if (!perusahaan) errors.push("Perusahaan wajib diisi");
  if (!name) errors.push("Vendor wajib diisi");
  if (!tahun) errors.push("Tahun wajib diisi");
  if (perusahaan.length > 200) errors.push("Perusahaan maksimal 200 karakter");
  if (name.length > 200) errors.push("Vendor maksimal 200 karakter");
  if (tahun.length > 20) errors.push("Tahun maksimal 20 karakter");
  const tahunTop = isTop ? toNullableText(raw.tahun_top) : null;
  if (tahunTop && !/^\d{4}$/.test(tahunTop)) errors.push("Tahun TOP harus berupa angka 4 digit");
  if (kategori && !(SUPPLIER_KATEGORI as readonly string[]).includes(kategori)) errors.push("Kategori tidak dikenali");

  return {
    fields: {
      perusahaan,
      name,
      tahun,
      sumber: toNullableText(raw.sumber),
      link_sumber: linkSumber,
      kategori: kategori || null,
      pic_name: toNullableText(raw.pic_name),
      no_telepon: toNullableText(raw.no_telepon),
      alamat: toNullableText(raw.alamat),
      is_top: isTop,
      tahun_top: tahunTop,
    },
    errors,
  };
}

function toInt(value: string | null, fallback: number): number {
  if (value === null || value.trim() === "") return fallback;
  const n = Number(value);
  return Number.isFinite(n) ? Math.floor(n) : fallback;
}

export function parseSupplierListQuery(params: {
  get(name: string): string | null;
}): SupplierListQuery {
  return {
    q: (params.get("q") ?? "").trim().slice(0, 100),
    perusahaan: (params.get("perusahaan") ?? "").trim(),
    sort: SUPPLIER_SORT_KEYS.find((k) => k === params.get("sort")) ?? "created_at",
    dir: params.get("dir") === "asc" ? "asc" : "desc",
    page: Math.max(1, toInt(params.get("page"), 1)),
    pageSize: Math.min(
      Math.max(toInt(params.get("pageSize"), SUPPLIER_DEFAULT_PAGE_SIZE), 1),
      SUPPLIER_MAX_PAGE_SIZE,
    ),
  };
}

export function buildSupplierFilter(
  query: SupplierListQuery,
): Record<string, unknown> {
  const filter: Record<string, unknown> = { deleted_at: null };

  if (query.perusahaan) filter.perusahaan = query.perusahaan;

  if (query.q) {
    const rx = { $regex: escapeRegex(query.q), $options: "i" };
    filter.$or = [
      { perusahaan: rx },
      { name: rx },
      { sumber: rx },
      { kategori: rx },
      { pic_name: rx },
      { no_telepon: rx },
      { alamat: rx },
    ];
  }

  return filter;
}
