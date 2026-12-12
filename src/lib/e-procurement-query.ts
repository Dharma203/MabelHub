/**
 * Query daftar e-procurement (mode `paginated=1`): parsing parameter URL menjadi
 * filter Mongo + spesifikasi urutan. Murni (tanpa akses database) agar bisa dites.
 *
 * Halaman /e-procurement-response memakai fungsi ini; route hanya menjalankan
 * hasilnya. Pemanggil lama (tanpa `paginated=1`) tidak menyentuh modul ini.
 */
import {
  DEFAULT_PAGE_SIZE,
  MAX_PAGE_SIZE,
  MAX_SEARCH_LENGTH,
  escapeRegex,
} from "./contract-query";
import { isValidDateString, shiftDate } from "./contract-status";
import { LIST_STATUSES, normalizeStatus } from "./e-procurement-status";

type ParamsLike = { get(name: string): string | null };

/** Kolom yang dicari kotak pencarian. */
export const SEARCH_FIELDS = [
  "requestId",
  "requestor",
  "pemohon",
  "lokasi",
  "segmen",
] as const;

/** Kolom yang nilai uniknya dipakai sebagai opsi filter multi-pilih. */
export const FACET_FIELDS = ["segmen", "pemohon", "requestor", "lokasi", "statusAkhir"] as const;
export type FacetField = (typeof FACET_FIELDS)[number];

/** Batas jumlah nilai per filter agar URL tidak tumbuh tanpa kendali. */
export const MAX_FILTER_VALUES = 50;
const MAX_VALUE_LENGTH = 120;

/** Request dianggap terlambat bila belum diambil lewat batas ini. */
export const DELAY_DAYS = 3;
export const DELAY_MS = DELAY_DAYS * 86_400_000;

/** Zona bisnis untuk rentang tanggal masuk (tanggal disimpan sebagai ISO UTC). */
const WIB_OFFSET = "+07:00";

export const SORT_KEYS = [
  "requestId",
  "requestor",
  "pemohon",
  "segmen",
  "lokasi",
  "itemCount",
  "totalQty",
  "tanggalSubmit",
  "deadlineUsulan",
  "statusUsulan",
  "draftingStartedAt",
] as const;
export type SortKey = (typeof SORT_KEYS)[number];
export type SortDir = "asc" | "desc";

/** Kolom yang nilainya dihitung dari `items` sehingga butuh aggregation. */
const DERIVED_SORTS: readonly SortKey[] = ["itemCount", "totalQty"];
const DERIVED_FIELD: Record<string, string> = {
  itemCount: "__itemCount",
  totalQty: "__totalQty",
};

// Antrean default: request terbaru (tanggal masuk terbaru) di atas.
export const DEFAULT_SORT: { key: SortKey; dir: SortDir } = {
  key: "tanggalSubmit",
  dir: "desc",
};

/** Tipe baris: "usulan" = punya usulan sales, "request" = request biasa. */
export const TIPE_OPTIONS = [
  { value: "request", label: "Request" },
  { value: "usulan", label: "Usulan Sales" },
];

export type EProcFilters = {
  q: string;
  segmen: string[];
  pemohon: string[];
  requestor: string[];
  lokasi: string[];
  statusAkhir: string[];
  /** Status aktif (Masuk/Drafting/Hold); kosong berarti semua yang berjalan. */
  status: string[];
  keterlambatan: "" | "normal" | "terlambat";
  tipe: string[];
  dateFrom: string;
  dateTo: string;
};

export type EProcListParams = EProcFilters & {
  page: number;
  pageSize: number;
  sort: { key: SortKey; dir: SortDir };
};

/** Pecah nilai multi-filter berkoma; trim, buang kosong, dedupe, batasi panjangnya. */
function parseList(raw: string | null): string[] {
  if (!raw) return [];
  const out: string[] = [];
  const seen = new Set<string>();
  for (const part of raw.split(",")) {
    const value = part.trim().slice(0, MAX_VALUE_LENGTH);
    if (!value || seen.has(value)) continue;
    seen.add(value);
    out.push(value);
    if (out.length >= MAX_FILTER_VALUES) break;
  }
  return out;
}

function isSortKey(value: string): value is SortKey {
  return (SORT_KEYS as readonly string[]).includes(value);
}

/** Status yang mungkin muncul di antrean; Done/Cancel ada di rekapitulasi. */
function parseStatuses(raw: string | null): string[] {
  const out: string[] = [];
  for (const value of parseList(raw)) {
    const status = normalizeStatus(value);
    if (!(LIST_STATUSES as readonly string[]).includes(status)) continue;
    if (out.includes(status)) continue;
    out.push(status);
  }
  return out;
}

function parseDate(raw: string | null): string {
  const value = (raw ?? "").trim();
  return isValidDateString(value) ? value : "";
}

export function parseEProcListParams(sp: ParamsLike): EProcListParams {
  const rawSort = (sp.get("sort") ?? "").trim();
  // Tanpa parameter sort, arah ikut DEFAULT_SORT (bukan selalu asc).
  const dir = !rawSort
    ? DEFAULT_SORT.dir
    : (sp.get("dir") ?? "").trim() === "desc"
      ? "desc"
      : "asc";
  const rawKeterlambatan = (sp.get("keterlambatan") ?? "").trim();

  return {
    q: (sp.get("q") ?? "").trim().slice(0, MAX_SEARCH_LENGTH),
    segmen: parseList(sp.get("segmen")),
    pemohon: parseList(sp.get("pemohon")),
    requestor: parseList(sp.get("requestor")),
    lokasi: parseList(sp.get("lokasi")),
    statusAkhir: parseList(sp.get("statusAkhir")),
    status: parseStatuses(sp.get("status")),
    keterlambatan:
      rawKeterlambatan === "normal" || rawKeterlambatan === "terlambat"
        ? rawKeterlambatan
        : "",
    tipe: parseList(sp.get("tipe")).filter((v) => TIPE_OPTIONS.some((o) => o.value === v)),
    dateFrom: parseDate(sp.get("dateFrom")),
    dateTo: parseDate(sp.get("dateTo")),
    page: Math.max(1, Math.floor(Number(sp.get("page"))) || 1),
    pageSize: Math.min(
      MAX_PAGE_SIZE,
      Math.max(1, Math.floor(Number(sp.get("pageSize"))) || DEFAULT_PAGE_SIZE),
    ),
    sort: { key: isSortKey(rawSort) ? rawSort : DEFAULT_SORT.key, dir },
  };
}

/** Awal hari WIB dari tanggal `YYYY-MM-DD`, sebagai ISO UTC. */
function wibStart(date: string): string {
  return new Date(`${date}T00:00:00${WIB_OFFSET}`).toISOString();
}

/**
 * Cakupan admin: hanya request yang punya barang di sub-kategori yang ditangani
 * admin ini. Kepemilikan per kategori diatur di e-procurement-claims, bukan di sini.
 * null = tanpa batasan (SUPERADMIN/ADMIN).
 */
export function buildEProcScope(
  allowedSubKategori: string[] | null = null,
): Record<string, unknown> {
  if (allowedSubKategori === null) return {};
  return { "items.subKategori": { $in: allowedSubKategori } };
}

/**
 * Filter Mongo untuk mode paginasi. `params.status` menyaring status berjalan;
 * dokumen lama tanpa `statusUsulan` dihitung sebagai "Masuk".
 * `dateTo` eksklusif (sampai akhir hari tersebut di WIB).
 */
export function buildEProcListFilter(
  params: EProcListParams,
  nowMs: number = Date.now(),
  allowedSubKategori: string[] | null = null,
): Record<string, unknown> {
  const clauses: Record<string, unknown>[] = [buildEProcScope(allowedSubKategori)];

  if (params.status.length) {
    const matchers: Record<string, unknown>[] = params.status.map((status) => ({
      statusUsulan: { $regex: `^${escapeRegex(status)}$`, $options: "i" },
    }));
    if (params.status.some((status) => normalizeStatus(status) === "Masuk")) {
      matchers.push({ statusUsulan: { $exists: false } });
    }
    clauses.push({ $or: matchers });
  }

  if (params.q) {
    const re = new RegExp(escapeRegex(params.q), "i");
    clauses.push({ $or: SEARCH_FIELDS.map((field) => ({ [field]: re })) });
  }
  for (const field of FACET_FIELDS) {
    const values = params[field];
    if (values.length) clauses.push({ [field]: { $in: values } });
  }

  // tanggalSubmit selalu string ISO (lihat POST), jadi batas umur bisa
  // dibandingkan leksikografis tanpa parsing tanggal di server.
  const cutoff = new Date(nowMs - DELAY_MS).toISOString();
  if (params.keterlambatan === "terlambat") {
    clauses.push({ tanggalSubmit: { $lt: cutoff } });
  } else if (params.keterlambatan === "normal") {
    clauses.push({ $nor: [{ tanggalSubmit: { $lt: cutoff } }] });
  }

  // Kedua tipe dipilih sama dengan tanpa filter.
  if (params.tipe.length === 1) clauses.push({ usulanSales: { $exists: params.tipe[0] === "usulan" } });

  if (params.dateFrom) clauses.push({ tanggalSubmit: { $gte: wibStart(params.dateFrom) } });
  if (params.dateTo) {
    clauses.push({ tanggalSubmit: { $lt: wibStart(shiftDate(params.dateTo, 1)) } });
  }

  if (clauses.length === 1) return clauses[0];
  return { $and: clauses };
}

export function isDerivedSort(key: SortKey): boolean {
  return DERIVED_SORTS.includes(key);
}

/**
 * Spesifikasi urutan untuk driver. Tie-breaker `requestId` menjaga paginasi
 * stabil saat banyak baris punya nilai sama.
 */
export function buildEProcSort(sort: { key: SortKey; dir: SortDir }): {
  spec: Record<string, 1 | -1>;
  derivedField: string | null;
} {
  const dir = sort.dir === "desc" ? -1 : 1;
  // requestId adalah tie-breaker itu sendiri; menambahkannya lagi akan
  // menimpa arah urutan yang diminta.
  const spec: Record<string, 1 | -1> =
    sort.key === "requestId" ? { requestId: dir } : { [sort.key]: dir, requestId: 1 };

  if (isDerivedSort(sort.key)) {
    return { spec: { [DERIVED_FIELD[sort.key]]: dir, requestId: 1 }, derivedField: DERIVED_FIELD[sort.key] };
  }
  return { spec, derivedField: null };
}

/** Expression aggregation yang menambahkan kolom turunan yang diminta sort. */
export function derivedSortStage(derivedField: string): Record<string, unknown> {
  const items = { $ifNull: ["$items", []] };
  const value =
    derivedField === DERIVED_FIELD.totalQty
      ? {
          $sum: {
            $map: {
              input: items,
              as: "it",
              in: {
                $convert: {
                  input: "$$it.qty",
                  to: "double",
                  onError: 0,
                  onNull: 0,
                },
              },
            },
          },
        }
      : { $size: items };
  return { $addFields: { [derivedField]: value } };
}
