import {
  CATALOG_LAINNYA_LABEL,
  CATALOG_MAIN_LABEL,
  categoryKeyOfCatalogLabel,
  categoryLabel,
  SPECIALIST_CATEGORIES,
} from "@/lib/roles";

export const MAX_BRAND_PHOTO_BYTES = 2 * 1024 * 1024;
export const MAX_TOTAL_BRAND_PHOTO_BYTES = 4 * 1024 * 1024;

type ProductFields = {
  kategori?: unknown;
  merek?: unknown;
  qty?: unknown;
};

export type SubCategoryMapping = {
  subKategori: string;
  group: string;
};

/** Pilihan sub-kategori terakhir bila tidak ada yang cocok. */
export const NO_SUBCATEGORY = "No Options";

/** Sub-kategori "Main Product"; sisanya di kategori yang sama masuk "Lainnya". Hanya tampilan form sales. */
const MAIN_PRODUCT_SUBCATEGORIES = [
  "VIDEOTRON",
  "SMART CLASSROOM",
  "GENSET SILENT",
  "GENSET OPEN",
  "INTERACTIVE FLAT PANEL",
  "PC AIO (ALL IN ONE)",
];

export type MainProductGroup = "MAIN" | "LAINNYA";

export function mainProductGroupOf(subKategori: string): MainProductGroup {
  const key = subKategori.trim().toLowerCase();
  return MAIN_PRODUCT_SUBCATEGORIES.some((name) => name.toLowerCase() === key)
    ? "MAIN"
    : "LAINNYA";
}

export const isSwastaKlpd = (klpd: string) => /\bswasta\b/i.test(klpd);

export function isValidStatusRing(klpd: string, statusRing: string) {
  return isSwastaKlpd(klpd)
    ? statusRing === "RING 4"
    : ["RING 1", "RING 2", "RING 3"].includes(statusRing);
}

export function requestorFieldsForKlpd(
  klpd: string,
  institution: string,
  satuanKerja: string,
  swastaEntity = "",
) {
  return isSwastaKlpd(klpd)
    ? {
        pemohon: swastaEntity,
        // Swasta B2B/B2C (Form Quotation QMS) tidak memakai ring; segmennya jenis swastanya.
        segmen: /\bb2[bc]\b/i.exec(klpd)?.[0].toUpperCase() ?? "RING 4",
      }
    : { pemohon: institution, segmen: satuanKerja };
}

export function normalizeBrandKey(brand: string) {
  return brand.trim().toLowerCase().replace(/\s+/g, " ");
}

export function subcategoriesForGroup(
  mappings: readonly SubCategoryMapping[],
  group: string,
) {
  return mappings
    .filter((mapping) => mapping.group === group)
    .map((mapping) => mapping.subKategori);
}

export function subcategoriesForMainProductGroup(
  mappings: readonly SubCategoryMapping[],
  group: string,
  part: MainProductGroup,
) {
  return subcategoriesForGroup(mappings, group).filter(
    (name) => mainProductGroupOf(name) === part,
  );
}

export function validateProductFields(
  items: readonly ProductFields[],
  klpd: unknown,
  categories: readonly string[] = SPECIALIST_CATEGORIES,
) {
  const hasActiveItem = items.some(
    (item) => typeof item.qty === "number" && item.qty > 0,
  );
  if (hasActiveItem && (typeof klpd !== "string" || !klpd.trim())) {
    return "KLPD wajib diisi.";
  }

  for (const [index, item] of items.entries()) {
    if (typeof item.qty !== "number" || item.qty <= 0) continue;
    if (
      typeof item.kategori !== "string" ||
      !categories.includes(item.kategori)
    ) {
      return `Produk ke-${index + 1}: kategori wajib diisi.`;
    }
  }
  return null;
}

export function validateBrandPhotos(
  input: unknown,
  items: readonly ProductFields[],
):
  | { ok: true; photos: Record<string, string> }
  | { ok: false; error: string } {
  if (input == null) return { ok: true, photos: {} };
  if (typeof input !== "object" || Array.isArray(input)) {
    return { ok: false, error: "Format foto merek tidak valid." };
  }

  const activeBrands = new Set(
    items
      .filter((item) => typeof item.qty === "number" && item.qty > 0)
      .map((item) =>
        typeof item.merek === "string" ? normalizeBrandKey(item.merek) : "",
      )
      .filter(Boolean),
  );
  const photos: Array<[string, string]> = [];
  const seenBrands = new Set<string>();
  let totalBytes = 0;
  // File lama di server, atau URL foto yang sudah tersimpan di storage.
  const uploadedPhotoPath =
    /^\/api\/(?:uploads\/e-procurement\/[a-z0-9_-]+\.(?:jpe?g|png|webp)|e-procurement\/requests\/[^/?\s]+\/photo\?[^\s]+)$/i;

  for (const [rawBrand, value] of Object.entries(input)) {
    const brand = normalizeBrandKey(rawBrand);
    if (
      !brand ||
      !activeBrands.has(brand) ||
      seenBrands.has(brand)
    ) {
      return {
        ok: false,
        error: "Foto hanya boleh ditambahkan satu kali untuk merek produk yang terdaftar.",
      };
    }
    if (typeof value !== "string") {
      return { ok: false, error: `Foto untuk merek "${rawBrand}" tidak valid.` };
    }
    if (uploadedPhotoPath.test(value)) {
      seenBrands.add(brand);
      photos.push([brand, value]);
      continue;
    }

    const match = value.match(
      /^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/]+={0,2})$/,
    );
    if (!match || match[2].length % 4 !== 0) {
      return {
        ok: false,
        error: `Foto untuk merek "${rawBrand}" harus berupa JPG, PNG, atau WebP.`,
      };
    }

    const padding = match[2].endsWith("==") ? 2 : match[2].endsWith("=") ? 1 : 0;
    const bytes = (match[2].length / 4) * 3 - padding;
    if (bytes > MAX_BRAND_PHOTO_BYTES) {
      return {
        ok: false,
        error: `Foto untuk merek "${rawBrand}" maksimal 2 MB.`,
      };
    }
    totalBytes += bytes;
    if (totalBytes > MAX_TOTAL_BRAND_PHOTO_BYTES) {
      return { ok: false, error: "Total ukuran semua foto maksimal 4 MB." };
    }
    seenBrands.add(brand);
    photos.push([brand, value]);
  }

  return { ok: true, photos: Object.fromEntries(photos) };
}

/** Pilihan KLPD Form Quotation: "Swasta" dipecah menjadi B2B dan B2C. */
export function splitSwastaKlpd(suggestions: readonly string[], query: string) {
  const needle = query.trim().toLowerCase();
  const swasta = ["Swasta B2B", "Swasta B2C"].filter((v) => v.toLowerCase().includes(needle));
  return [...suggestions.filter((v) => !/^swasta$/i.test(v.trim())), ...swasta];
}

/** Baris template Excel Form Quotation: Kategori, Sub-Kategori, Merk, Qty, Spesifikasi, Pagu, Harga Tayang, Link Inaproc, Link E-Commerce. */
export function parseQuotationRows(rows: readonly unknown[][], categories: readonly string[]) {
  const cell = (v: unknown) => String(v ?? "").trim();
  const money = (v: unknown): number | "" => (cell(v) && Number.isFinite(Number(v)) ? Number(v) : "");
  return rows
    .map((row) => {
      const name = cell(row[0]).toLowerCase();
      return {
        kategori: categories.find((c) => c.toLowerCase() === name || categoryLabel(c).toLowerCase() === name) ?? "",
        subKategori: cell(row[1]),
        merek: cell(row[2]),
        qty: Math.max(1, Number(row[3]) || 1),
        spesifikasi: cell(row[4]),
        paguPerItem: money(row[5]),
        hargaTayang: money(row[6]),
        linkInaproc: cell(row[7]),
        linkEcom: cell(row[8]),
      };
    })
    .filter((item) => item.merek || item.subKategori || item.spesifikasi);
}

type CatalogProductInfo = {
  namaProduk?: string;
  kategori?: string;
  subKategori?: string;
  merek?: string;
  spesifikasiProduk?: string;
  hargaProduk?: number;
  linkArdit?: string;
  linkMabel?: string;
};

/** Isian baris Daftar Produk dari produk katalog; yang tidak cocok dengan pilihan form dikosongkan. */
export function catalogProductToItemFields(
  product: CatalogProductInfo,
  categories: readonly string[],
  mappings: readonly SubCategoryMapping[],
  bendera = "",
) {
  const label = (product.kategori ?? "").trim().toLowerCase();
  const kategori =
    categoryKeyOfCatalogLabel(label) ??
    categories.find((c) => categoryLabel(c).toLowerCase() === label) ??
    "";
  const mainGroup: MainProductGroup | undefined =
    label === CATALOG_MAIN_LABEL.toLowerCase() ? "MAIN" : label === CATALOG_LAINNYA_LABEL.toLowerCase() ? "LAINNYA" : undefined;
  const sub = (product.subKategori ?? "").trim().toLowerCase();
  const subKategori =
    subcategoriesForGroup(mappings, kategori).find((s) => s.trim().toLowerCase() === sub) ?? "";
  const merek = (product.merek ?? "").trim();
  return {
    merek: merek === "Tanpa Merek" ? "" : merek,
    kategori,
    mainGroup,
    subKategori,
    spesifikasi: (product.spesifikasiProduk || product.namaProduk || "").trim(),
    hargaTayang: product.hargaProduk && product.hargaProduk > 0 ? product.hargaProduk : "",
    // Bendera Ardit memakai link Ardit, selain itu link Mabel; yang kosong diisi link satunya.
    linkInaproc: (/ardit/i.test(bendera)
      ? product.linkArdit || product.linkMabel
      : product.linkMabel || product.linkArdit) ?? "",
  } as const;
}

/** Kata kunci penyedia katalog untuk satu bendera (Ardit / Mabel); bendera lain dipakai apa adanya. */
export function penyediaForBendera(bendera: string) {
  const name = bendera.trim();
  return /ardit/i.test(name) ? "ardit" : /mabel/i.test(name) ? "mabel" : name;
}
