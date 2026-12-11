import { SPECIALIST_CATEGORIES } from "@/lib/roles";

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
        segmen: "RING 4",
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
