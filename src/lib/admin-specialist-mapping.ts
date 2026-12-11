/**
 * Aturan murni Mapping Admin Spesialisasi: satu admin punya satu spesialisasi
 * utama dan boleh punya beberapa spesialisasi lain. Belum dipakai untuk hak akses.
 */
import {
  CATEGORY_LABELS,
  parseSpecialistCategories,
  SPECIALIST_CATEGORIES,
  type SpecialistCategory,
} from "@/lib/roles";

export const ADMIN_MAPPING_COLLECTION = "admin_specialist_mappings";
export const ADMIN_MAPPING_DEFAULT_PAGE_SIZE = 25;
export const ADMIN_MAPPING_MAX_PAGE_SIZE = 100;

export type AdminMappingFields = {
  userId: string;
  spesialisasiUtama: SpecialistCategory;
  otherSpesialisasi: SpecialistCategory[];
};

export type AdminMappingDoc = AdminMappingFields & {
  created_at: Date;
  created_by: { _id: string; name: string };
  updated_at: Date;
  updated_by: { _id: string; name: string };
};

export type AdminOption = {
  userId: string;
  fullName: string;
  username: string;
  isActive: boolean;
};

export type AdminMappingRow = AdminMappingFields &
  Omit<AdminOption, "userId"> & {
    created_at?: string;
    created_by_name: string;
    updated_at?: string;
    updated_by_name: string;
  };

export const ADMIN_MAPPING_SORT_KEYS = ["fullName", "spesialisasiUtama", "updated_at"] as const;
export type AdminMappingSortKey = (typeof ADMIN_MAPPING_SORT_KEYS)[number];

export type AdminMappingListQuery = {
  q: string;
  spesialisasi: SpecialistCategory | "";
  sort: AdminMappingSortKey;
  dir: "asc" | "desc";
  page: number;
  pageSize: number;
};

function toCategory(value: unknown): SpecialistCategory | null {
  return parseSpecialistCategories([value])?.[0] ?? null;
}

/** `errors` berisi pesan siap tampil; `fields` hanya sah bila `errors` kosong. */
export function normalizeAdminMappingInput(input: unknown): {
  fields: AdminMappingFields;
  errors: string[];
} {
  const raw = (input && typeof input === "object" ? input : {}) as Record<string, unknown>;
  const userId = typeof raw.userId === "string" ? raw.userId.trim() : "";
  const utama = toCategory(raw.spesialisasiUtama);
  const others = parseSpecialistCategories(raw.otherSpesialisasi ?? []);

  const errors: string[] = [];
  if (!userId) errors.push("Admin wajib dipilih");
  if (!utama) errors.push("Spesialisasi utama wajib dipilih");
  if (!others) errors.push("Other spesialisasi tidak dikenali");
  else if (utama && others.includes(utama)) {
    errors.push("Spesialisasi utama tidak boleh dipilih lagi di Other spesialisasi");
  }

  return {
    fields: {
      userId,
      spesialisasiUtama: utama ?? SPECIALIST_CATEGORIES[0],
      otherSpesialisasi: SPECIALIST_CATEGORIES.filter((c) => others?.includes(c)),
    },
    errors,
  };
}

function toPositiveInt(value: string | null, fallback: number): number {
  const n = Math.floor(Number(value));
  return Number.isFinite(n) && n >= 1 ? n : fallback;
}

export function parseAdminMappingListQuery(params: {
  get(name: string): string | null;
}): AdminMappingListQuery {
  const sort = ADMIN_MAPPING_SORT_KEYS.find((k) => k === params.get("sort")) ?? "fullName";
  return {
    q: (params.get("q") ?? "").trim().slice(0, 100),
    spesialisasi: toCategory(params.get("spesialisasi")) ?? "",
    sort,
    dir: params.get("dir") === "desc" ? "desc" : "asc",
    page: toPositiveInt(params.get("page"), 1),
    pageSize: Math.min(
      toPositiveInt(params.get("pageSize"), ADMIN_MAPPING_DEFAULT_PAGE_SIZE),
      ADMIN_MAPPING_MAX_PAGE_SIZE,
    ),
  };
}

/**
 * Filter, urut, dan potong halaman di memori: jumlah baris dibatasi jumlah user
 * admin, dan nama admin berasal dari koleksi users.
 */
export function listAdminMappings(rows: AdminMappingRow[], query: AdminMappingListQuery) {
  const needle = query.q.toLowerCase();
  const filtered = rows.filter((row) => {
    const categories = [row.spesialisasiUtama, ...row.otherSpesialisasi];
    if (query.spesialisasi && !categories.includes(query.spesialisasi)) return false;
    if (!needle) return true;
    return [row.fullName, row.username, ...categories.map((c) => CATEGORY_LABELS[c])].some((text) =>
      text.toLowerCase().includes(needle),
    );
  });

  const value = (row: AdminMappingRow) =>
    query.sort === "spesialisasiUtama" ? CATEGORY_LABELS[row.spesialisasiUtama] : (row[query.sort] ?? "");
  const direction = query.dir === "asc" ? 1 : -1;
  filtered.sort(
    (a, b) => value(a).localeCompare(value(b), "id") * direction || a.userId.localeCompare(b.userId),
  );

  const total = filtered.length;
  const totalPages = Math.max(1, Math.ceil(total / query.pageSize));
  const page = Math.min(query.page, totalPages);

  return {
    data: filtered.slice((page - 1) * query.pageSize, page * query.pageSize),
    pagination: { page, pageSize: query.pageSize, total, totalPages },
  };
}
