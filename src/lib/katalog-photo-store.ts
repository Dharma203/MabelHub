import type { Db } from "mongodb";

import { isOwnUpload, type PhotoKeys } from "@/lib/eproc-photos";
import { catalogPhotoKeyOf, catalogPhotoUrl, type CatalogPhotoInput } from "@/lib/katalog-photos";

export const CATALOG_COLLECTION = "katalog_produk";

type Resolved =
  | { ok: true; fotoKeys: PhotoKeys[]; urls: string[] }
  | { ok: false; error: string };

let indexReady: Promise<unknown> | undefined;

/** Penyaji foto mencari produk lewat key, jadi key perlu index. */
export function ensureCatalogPhotoIndex(db: Db) {
  indexReady ??= db
    .collection(CATALOG_COLLECTION)
    .createIndex({ "fotoKeys.fotoKey": 1 })
    .catch((error) => {
      indexReady = undefined;
      throw error;
    });
  return indexReady;
}

const isExternalUrl = (url: string) => /^https?:\/\//i.test(url);

/**
 * Foto baru harus hasil unggahan user ini (token). Foto yang sudah tersimpan cukup dikirim URL-nya
 * dan harus ada di katalog (boleh milik produk lain, mis. saat menyalin). Tautan luar dari impor Excel
 * dan nilai lama milik produk ini (`keep`) dibiarkan.
 */
export async function resolveCatalogPhotos(
  db: Db,
  userId: string,
  inputs: readonly CatalogPhotoInput[],
  keep: readonly string[] = [],
): Promise<Resolved> {
  const stored = new Set<string>();
  for (const input of inputs) {
    const key = input.url ? catalogPhotoKeyOf(input.url) : null;
    if (key) stored.add(key);
  }

  const known = new Map<string, string>();
  if (stored.size > 0) {
    await ensureCatalogPhotoIndex(db);
    const docs = await db
      .collection<{ fotoKeys?: PhotoKeys[] }>(CATALOG_COLLECTION)
      .find({ "fotoKeys.fotoKey": { $in: [...stored] } }, { projection: { _id: 0, fotoKeys: 1 } })
      .toArray();
    for (const doc of docs) for (const k of doc.fotoKeys ?? []) known.set(k.fotoKey, k.thumbKey);
  }

  const fotoKeys: PhotoKeys[] = [];
  const urls: string[] = [];
  for (const input of inputs) {
    if (input.fotoKey && input.thumbKey && input.token) {
      const keys = { fotoKey: input.fotoKey, thumbKey: input.thumbKey };
      if (!isOwnUpload({ ...keys, token: input.token }, userId)) {
        return { ok: false, error: "Foto tidak valid, unggah ulang." };
      }
      fotoKeys.push(keys);
      urls.push(catalogPhotoUrl(keys.fotoKey));
      continue;
    }
    const url = input.url ?? "";
    const key = catalogPhotoKeyOf(url);
    if (key) {
      const thumbKey = known.get(key);
      if (!thumbKey) return { ok: false, error: "Foto tidak ditemukan di katalog, unggah ulang." };
      fotoKeys.push({ fotoKey: key, thumbKey });
      urls.push(catalogPhotoUrl(key));
    } else if (isExternalUrl(url) || keep.includes(url)) {
      urls.push(url);
    } else {
      return { ok: false, error: "Foto tidak valid, unggah ulang." };
    }
  }
  return { ok: true, fotoKeys, urls };
}

/** Key object untuk disajikan; null bila key bukan milik produk mana pun. */
export async function findCatalogPhotoObjectKey(db: Db, fotoKey: string, size: "full" | "thumb") {
  await ensureCatalogPhotoIndex(db);
  const doc = await db
    .collection<{ fotoKeys?: PhotoKeys[] }>(CATALOG_COLLECTION)
    .findOne({ "fotoKeys.fotoKey": fotoKey }, { projection: { _id: 0, fotoKeys: 1 } });
  const match = doc?.fotoKeys?.find((k) => k.fotoKey === fotoKey);
  return match ? (size === "thumb" ? match.thumbKey : match.fotoKey) : null;
}
