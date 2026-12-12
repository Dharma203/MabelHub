import { isOwnUpload, type PhotoKeys } from "@/lib/eproc-photos";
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

