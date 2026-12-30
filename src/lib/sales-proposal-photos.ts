import type { Db } from "mongodb";

import { isOwnUpload, photoUrl, signUpload, type PhotoKeys } from "@/lib/eproc-photos";
import { normalizeBrandKey, photoKeyOf } from "@/lib/eproc-product-fields";
import { resolveCatalogPhotos } from "@/lib/katalog-photo-store";
import { CATALOG_PHOTO_PATH } from "@/lib/katalog-photos";
import { proposalPhotoUrl, type ProposalAttachment, type ProposalItem } from "@/lib/sales-proposal";

type Resolved =
  | { ok: true; items: ProposalItem[] }
  | { ok: false; error: string };

const keysOf = (items: readonly ProposalItem[]): PhotoKeys[] =>
  items.flatMap((it) =>
    [...it.lampiran, ...(it.foto ? [it.foto] : [])].flatMap((l) =>
      l.fotoKey && l.thumbKey ? [{ fotoKey: l.fotoKey, thumbKey: l.thumbKey }] : [],
    ),
  );

/** Foto produk katalog: key datang dari katalog (server), jadi tidak perlu token unggahan. */
export function withCatalogPhotos(
  items: readonly ProposalItem[],
  photos: ReadonlyMap<string, PhotoKeys>,
): ProposalItem[] {
  return items.map((item) => {
    const keys = item.produkId ? photos.get(item.produkId) : undefined;
    const { foto: _stale, ...rest } = item;
    return keys ? { ...rest, foto: { url: "", caption: "", ...keys } } : rest;
  });
}

/**
 * Objek di storage tidak dihapus saat gambar dilepas: katalog produk masih bisa memakai URL-nya.
 * Gambar baru harus hasil unggahan user ini (token); gambar lama harus sudah ada di usulan sebelumnya.
 * `url` gambar di storage dibentuk server, bukan dipercaya dari klien.
 */
export function resolveProposalPhotos(
  items: readonly ProposalItem[],
  requestId: string,
  userId: string,
  previous: readonly ProposalItem[],
): Resolved {
  const kept = new Set(keysOf(previous).map((k) => k.fotoKey + "|" + k.thumbKey));
  const resolved: ProposalItem[] = [];
  for (const item of items) {
    const lampiran: ProposalAttachment[] = [];
    for (const image of item.lampiran) {
      const { fotoKey, thumbKey, token, ...rest } = image;
      if (!fotoKey || !thumbKey) {
        lampiran.push(rest);
        continue;
      }
      const owned = token !== undefined && isOwnUpload({ fotoKey, thumbKey, token }, userId);
      if (!owned && !kept.has(fotoKey + "|" + thumbKey)) {
        return { ok: false, error: `Produk "${item.nama}": gambar tidak valid, unggah ulang.` };
      }
      lampiran.push({ ...rest, url: proposalPhotoUrl(requestId, fotoKey), fotoKey, thumbKey });
    }
    const foto =
      item.foto?.fotoKey && item.foto.thumbKey
        ? { ...item.foto, url: proposalPhotoUrl(requestId, item.foto.fotoKey) }
        : undefined;
    resolved.push({ ...item, lampiran, ...(foto ? { foto } : {}) });
  }
  return { ok: true, items: resolved };
}

/** Key thumbnail atau foto penuh milik usulan; null bila key bukan miliknya. */
export function findProposalPhotoKey(items: readonly ProposalItem[], fotoKey: string, size: "full" | "thumb") {
  const match = keysOf(items).find((k) => k.fotoKey === fotoKey);
  return match ? (size === "thumb" ? match.thumbKey : match.fotoKey) : null;
}


export type RequestPhotos = {
  requestId: string;
  brandPhotos?: Record<string, string>;
  brandPhotoKeys?: Record<string, PhotoKeys>;
  adminPhotoKeys?: Record<string, PhotoKeys>;
};

/**
 * Foto barang request (Sales, kalau tidak ada milik Admin) sebagai lampiran usulan. Object yang sama dipakai;
 * token membuat key itu lolos pemeriksaan saat usulan disimpan.
 */
export function requestAttachment(
  doc: RequestPhotos,
  userId: string,
  item: { fotoId?: string; merek?: string },
): ProposalAttachment | undefined {
  const brands = [photoKeyOf(item), normalizeBrandKey(item.merek ?? "")];
  for (const [source, scope] of [[doc.brandPhotoKeys, undefined], [doc.adminPhotoKeys, "admin"]] as const) {
    const brand = brands.find((b) => source?.[b]);
    if (!brand) continue;
    const { fotoKey, thumbKey } = source![brand];
    const keys = { fotoKey, thumbKey };
    return { url: photoUrl(doc.requestId, brand, keys, "full", scope), caption: "", ...keys, token: signUpload(keys, userId) };
  }
  const legacy = brands.map((b) => doc.brandPhotos?.[b]).find((url) => url?.startsWith("/api/uploads/e-procurement/"));
  return legacy ? { url: legacy, caption: "" } : undefined;
}

/** Lampiran berupa URL foto katalog diberi key object-nya (dicek ada di katalog). */
export async function signCatalogAttachments(db: Db, userId: string, items: readonly ProposalItem[]): Promise<Resolved> {
  const signed: ProposalItem[] = [];
  for (const item of items) {
    const lampiran: ProposalAttachment[] = [];
    for (const image of item.lampiran) {
      if (image.fotoKey || !image.url.startsWith(`${CATALOG_PHOTO_PATH}?`)) {
        lampiran.push(image);
        continue;
      }
      const found = await resolveCatalogPhotos(db, userId, [{ url: image.url }]);
      if (!found.ok) return { ok: false, error: `Produk "${item.nama}": ${found.error}` };
      const { fotoKey, thumbKey } = found.fotoKeys[0];
      lampiran.push({ ...image, fotoKey, thumbKey, token: signUpload({ fotoKey, thumbKey }, userId) });
    }
    signed.push({ ...item, lampiran });
  }
  return { ok: true, items: signed };
}

/** Foto request yang diganti/dihapus tetapi masih dilampirkan di usulan tidak boleh dihapus dari storage. */
export function unusedByProposal(removed: readonly PhotoKeys[], items: readonly ProposalItem[] = []): PhotoKeys[] {
  const used = new Set(keysOf(items).map((k) => k.fotoKey));
  return removed.filter((k) => !used.has(k.fotoKey));
}
