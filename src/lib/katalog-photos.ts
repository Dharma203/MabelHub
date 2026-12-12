/**
 * Foto katalog produk di storage (S3). Dokumen menyimpan `fotoKeys` (urutan sama dengan foto)
 * dan `fotoUtama` / `fotoLainnya` berisi URL penyaji aplikasi, sehingga pembaca lama tetap jalan.
 * Murni (tanpa I/O) agar dipakai halaman, API, dan penyusun usulan.
 */

export const CATALOG_PHOTO_PATH = "/api/katalog-produk/photo";
export const MAX_CATALOG_PHOTOS = 5;

/** Foto kiriman form: yang sudah tersimpan cukup `url`, yang baru berisi key + token unggahan. */
export type CatalogPhotoInput = { url?: string; fotoKey?: string; thumbKey?: string; token?: string };

/** Alamat penyaji foto; mengarahkan ke signed URL. */
export function catalogPhotoUrl(fotoKey: string, size: "full" | "thumb" = "full"): string {
  const query = new URLSearchParams({ key: fotoKey, size });
  return `${CATALOG_PHOTO_PATH}?${query}`;
}

/** Key foto dari URL penyaji; null untuk URL lain (Base64 lama, tautan luar). */
export function catalogPhotoKeyOf(url: string): string | null {
  if (!url.startsWith(`${CATALOG_PHOTO_PATH}?`)) return null;
  return new URLSearchParams(url.slice(CATALOG_PHOTO_PATH.length + 1)).get("key");
}

/** Thumbnail untuk foto di storage; URL lain dipakai apa adanya. */
export function catalogThumbUrl(url: string): string {
  return url.startsWith(`${CATALOG_PHOTO_PATH}?`) ? url.replace("size=full", "size=thumb") : url;
}

/** URL gambar contoh bawaan saat produk tidak punya foto; bukan foto produk. */
export const isPlaceholderPhoto = (url: string | undefined): boolean =>
  !url || url.includes("images.unsplash.com");

const text = (v: unknown) => (typeof v === "string" ? v.trim() : "");

export function parseCatalogPhotoInputs(
  raw: unknown,
): { ok: true; value: CatalogPhotoInput[] } | { ok: false; error: string } {
  if (!Array.isArray(raw)) return { ok: false, error: "Daftar foto tidak valid." };
  if (raw.length > MAX_CATALOG_PHOTOS) return { ok: false, error: `Maksimal ${MAX_CATALOG_PHOTOS} foto per produk.` };
  const value: CatalogPhotoInput[] = [];
  for (const entry of raw) {
    const e = (entry && typeof entry === "object" ? entry : {}) as Record<string, unknown>;
    const fotoKey = text(e.fotoKey);
    const thumbKey = text(e.thumbKey);
    const token = text(e.token);
    const url = text(e.url);
    if (fotoKey || thumbKey || token) {
      if (!fotoKey || !thumbKey || !token) return { ok: false, error: "Foto tidak valid, unggah ulang." };
      value.push({ fotoKey, thumbKey, token });
    } else if (url) {
      value.push({ url });
    } else {
      return { ok: false, error: "Foto tidak valid, unggah ulang." };
    }
  }
  return { ok: true, value };
}
