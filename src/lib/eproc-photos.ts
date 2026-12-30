import { createHmac, randomUUID, timingSafeEqual } from "crypto";
import type { Db } from "mongodb";
import { normalizeBrandKey, photoKeyOf } from "@/lib/eproc-product-fields";
import { resolveCatalogPhotos } from "@/lib/katalog-photo-store";
import { CATALOG_PHOTO_PATH } from "@/lib/katalog-photos";
import { persistBrandPhotos } from "@/lib/eproc-brand-photo-storage";
import type { ImageType } from "@/lib/image-bytes";
import { getStorage } from "@/lib/storage";

/** Object foto di storage. Yang disimpan di MongoDB key-nya, bukan URL. */
/** `shared` = object milik katalog yang dipakai bersama; tidak boleh dihapus dari request. */
export type PhotoKeys = { fotoKey: string; thumbKey: string; shared?: boolean };
/** Hasil API upload; token membuktikan key itu diunggah oleh user tersebut. */
export type UploadedPhoto = PhotoKeys & { token: string };

type PhotoDoc = {
  requestId: string;
  brandPhotos?: Record<string, string>;
  brandPhotoKeys?: Record<string, PhotoKeys>;
  /** Foto produk yang diunggah Admin Spesialisasi; terpisah dari foto Sales. */
  adminPhotoKeys?: Record<string, PhotoKeys>;
};

const KEY_PATTERN =
  /^e-procurement\/\d{4}\/\d{2}\/[0-9a-f-]{36}(_thumb)?\.(webp|jpg)$/;

export function newPhotoKeys(full: ImageType, thumb: ImageType, now = new Date()): PhotoKeys {
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const base = `e-procurement/${now.getFullYear()}/${month}/${randomUUID()}`;
  return {
    fotoKey: `${base}.${full.extension}`,
    thumbKey: `${base}_thumb.${thumb.extension}`,
  };
}

export function signUpload(keys: PhotoKeys, userId: string): string {
  const secret = process.env.JWT_SECRET;
  if (!secret) throw new Error("JWT_SECRET belum diisi di environment");
  return createHmac("sha256", secret)
    .update(`upload:${userId}:${keys.fotoKey}:${keys.thumbKey}`)
    .digest("hex");
}

export function isOwnUpload(value: unknown, userId: string): value is UploadedPhoto {
  if (typeof value !== "object" || value === null) return false;
  const { fotoKey, thumbKey, token } = value as Partial<UploadedPhoto>;
  if (typeof fotoKey !== "string" || typeof thumbKey !== "string" || typeof token !== "string") {
    return false;
  }
  if (!KEY_PATTERN.test(fotoKey) || !KEY_PATTERN.test(thumbKey)) return false;
  const expected = Buffer.from(signUpload({ fotoKey, thumbKey }, userId));
  const given = Buffer.from(token);
  return given.length === expected.length && timingSafeEqual(given, expected);
}

/** Alamat aplikasi yang cek login lalu mengarahkan ke signed URL. */
export function photoUrl(requestId: string, brand: string, keys: PhotoKeys, size: "full" | "thumb", scope?: "admin") {
  // `v` berubah saat foto diganti, supaya browser tidak memakai redirect lama.
  const version = keys.fotoKey.slice(keys.fotoKey.lastIndexOf("/") + 1).split(".")[0];
  const query = new URLSearchParams({ brand, size, v: version });
  if (scope) query.set("scope", scope);
  return `/api/e-procurement/requests/${encodeURIComponent(requestId)}/photo?${query}`;
}

/** Foto per merek untuk ditampilkan: data lama apa adanya, data baru lewat photoUrl. */
export function photoView(doc: PhotoDoc) {
  const brandPhotos: Record<string, string> = { ...doc.brandPhotos };
  const brandThumbs: Record<string, string> = { ...doc.brandPhotos };
  for (const [brand, keys] of Object.entries(doc.brandPhotoKeys ?? {})) {
    brandPhotos[brand] = photoUrl(doc.requestId, brand, keys, "full");
    brandThumbs[brand] = photoUrl(doc.requestId, brand, keys, "thumb");
  }
  return { brandPhotos, brandThumbs };
}

/** Foto per merek yang diunggah Admin Spesialisasi. */
export function adminPhotoView(doc: Pick<PhotoDoc, "requestId" | "adminPhotoKeys">) {
  const adminPhotos: Record<string, string> = {};
  const adminThumbs: Record<string, string> = {};
  for (const [brand, keys] of Object.entries(doc.adminPhotoKeys ?? {})) {
    adminPhotos[brand] = photoUrl(doc.requestId, brand, keys, "full", "admin");
    adminThumbs[brand] = photoUrl(doc.requestId, brand, keys, "thumb", "admin");
  }
  return { adminPhotos, adminThumbs };
}

/** Seperti photoView, hanya untuk merek barang yang terlihat oleh penampil. */
export function photoViewForItems(doc: object, items: unknown) {
  const brands = new Set(
    (Array.isArray(items) ? (items as Array<{ fotoId?: string; merek?: string }>) : []).map((it) =>
      photoKeyOf(it),
    ),
  );
  const view = photoView(doc as PhotoDoc);
  const only = (photos: Record<string, string>) =>
    Object.fromEntries(Object.entries(photos).filter(([brand]) => brands.has(brand)));
  return { brandPhotos: only(view.brandPhotos), brandThumbs: only(view.brandThumbs) };
}

type Resolved =
  | {
      ok: true;
      brandPhotos: Record<string, string>;
      brandPhotoKeys: Record<string, PhotoKeys>;
      /** Object yang tidak dipakai lagi; hapus setelah database tersimpan. */
      removed: PhotoKeys[];
    }
  | { ok: false; error: string };

/**
 * Gabungkan kiriman form dengan foto yang sudah tersimpan.
 * `photos` berisi foto yang dipertahankan (URL tampil atau data lama);
 * `uploads` berisi foto baru hasil API upload.
 */
export async function resolvePhotos(input: {
  requestId: string;
  userId: string;
  photos: Record<string, string>;
  uploads: unknown;
  items: ReadonlyArray<{ fotoId?: string; merek?: string; qty?: number | "" }>;
  db: Db;
  existing?: PhotoDoc;
}): Promise<Resolved> {
  const { requestId, userId, photos, existing } = input;
  const kept = existing?.brandPhotoKeys ?? {};
  const brandPhotoKeys: Record<string, PhotoKeys> = {};
  const legacy: Record<string, string> = {};
  const fresh: Record<string, string> = {};

  for (const [brand, value] of Object.entries(photos)) {
    if (value.startsWith(`${CATALOG_PHOTO_PATH}?`)) {
      const found = await resolveCatalogPhotos(input.db, userId, [{ url: value }]);
      if (!found.ok) return { ok: false, error: found.error };
      brandPhotoKeys[brand] = { ...found.fotoKeys[0], shared: true };
    } else if (value.startsWith("/api/e-procurement/requests/")) {
      const keys = kept[brand];
      if (!keys) return { ok: false, error: `Unggah ulang foto untuk merek "${brand}".` };
      brandPhotoKeys[brand] = keys;
    } else if (existing?.brandPhotos?.[brand] === value || !value.startsWith("data:")) {
      legacy[brand] = value;
    } else {
      // Base64 baru hanya datang dari halaman lama yang belum dimuat ulang.
      fresh[brand] = value;
    }
  }

  const activeBrands = new Set(
    input.items
      .filter((item) => typeof item.qty === "number" && item.qty > 0)
      .map(photoKeyOf),
  );
  const uploads = typeof input.uploads === "object" && input.uploads ? input.uploads : {};
  for (const [rawBrand, value] of Object.entries(uploads)) {
    const brand = normalizeBrandKey(rawBrand);
    if (!activeBrands.has(brand) || !isOwnUpload(value, userId)) {
      return { ok: false, error: `Foto untuk merek "${rawBrand}" tidak valid, unggah ulang.` };
    }
    brandPhotoKeys[brand] = { fotoKey: value.fotoKey, thumbKey: value.thumbKey };
    delete legacy[brand];
    delete fresh[brand];
  }

  const used = new Set(Object.values(brandPhotoKeys).map((k) => k.fotoKey));
  return {
    ok: true,
    brandPhotos: {
      ...legacy,
      ...(Object.keys(fresh).length ? await persistBrandPhotos(fresh, requestId) : {}),
    },
    brandPhotoKeys,
    removed: Object.values(kept).filter((k) => !used.has(k.fotoKey)),
  };
}

/** Hapus foto dan thumbnail. Kegagalan hanya dicatat: data sudah tersimpan tanpa object ini. */
export async function deletePhotos(photos: PhotoKeys[]): Promise<void> {
  for (const { fotoKey, thumbKey, shared } of photos) {
    if (shared) continue;
    for (const key of [fotoKey, thumbKey]) {
      try {
        await getStorage().delete(key);
      } catch (error) {
        console.error(`Gagal menghapus object ${key}:`, error);
      }
    }
  }
}
