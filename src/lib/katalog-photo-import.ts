import dns from "dns/promises";
import net from "net";
import sharp from "sharp";

import { newPhotoKeys, type PhotoKeys } from "@/lib/eproc-photos";
import { catalogPhotoKeyOf, catalogPhotoUrl, isPlaceholderPhoto } from "@/lib/katalog-photos";
import { getStorage } from "@/lib/storage";

const MAX_DOWNLOAD_BYTES = 10 * 1024 * 1024;
const DOWNLOAD_TIMEOUT_MS = 20_000;
const MAX_REDIRECTS = 3;

/** Alamat yang tidak boleh diakses server (cegah SSRF lewat URL foto di Excel). */
function isPrivateIp(ip: string): boolean {
  if (net.isIPv4(ip)) {
    const [a, b] = ip.split(".").map(Number);
    return (
      a === 10 || a === 127 || a === 0 ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      (a === 100 && b >= 64 && b <= 127)
    );
  }
  const v = ip.toLowerCase();
  return v === "::1" || v === "::" || v.startsWith("fc") || v.startsWith("fd") || v.startsWith("fe80") || v.startsWith("::ffff:");
}

async function assertPublicHost(url: URL): Promise<void> {
  if (url.protocol !== "https:" && url.protocol !== "http:") throw new Error("Protokol tidak didukung");
  const host = url.hostname.replace(/^\[|\]$/g, "");
  const addrs = net.isIP(host) ? [{ address: host }] : await dns.lookup(host, { all: true });
  if (addrs.length === 0 || addrs.some((a) => isPrivateIp(a.address))) {
    throw new Error("Alamat foto tidak diizinkan");
  }
}

async function download(rawUrl: string): Promise<Buffer> {
  let url = new URL(rawUrl);
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    await assertPublicHost(url);
    const res = await fetch(url, {
      redirect: "manual",
      signal: AbortSignal.timeout(DOWNLOAD_TIMEOUT_MS),
      headers: { accept: "image/*", "user-agent": "Mozilla/5.0 MabelHub-Import" },
    });
    if (res.status >= 300 && res.status < 400 && res.headers.get("location")) {
      url = new URL(res.headers.get("location")!, url);
      continue;
    }
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const type = res.headers.get("content-type") ?? "";
    if (!type.startsWith("image/")) throw new Error("Bukan gambar");
    if (Number(res.headers.get("content-length") ?? 0) > MAX_DOWNLOAD_BYTES) throw new Error("Gambar terlalu besar");
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length > MAX_DOWNLOAD_BYTES) throw new Error("Gambar terlalu besar");
    return buf;
  }
  throw new Error("Terlalu banyak redirect");
}

export type ImportedPhoto = { url: string; keys: PhotoKeys };

/** Unduh gambar dari URL luar, ubah ke WebP (full + thumb), simpan ke storage aktif (S3/local). */
export async function importExternalPhoto(rawUrl: string): Promise<ImportedPhoto> {
  const source = await download(rawUrl);
  const base = sharp(source).rotate();
  const foto = await base.clone().resize(1600, 1600, { fit: "inside", withoutEnlargement: true }).webp({ quality: 80 }).toBuffer();
  const thumb = await base.clone().resize(300, 300, { fit: "inside", withoutEnlargement: true }).webp({ quality: 75 }).toBuffer();

  const webp = { contentType: "image/webp", extension: "webp" } as const;
  const keys = newPhotoKeys(webp, webp);
  const storage = getStorage();
  await storage.put(keys.fotoKey, foto, "image/webp");
  await storage.put(keys.thumbKey, thumb, "image/webp");
  return { url: catalogPhotoUrl(keys.fotoKey), keys };
}

/** True bila nilai foto adalah tautan luar nyata yang perlu dipindah ke storage. */
export function needsPhotoUpload(url: unknown): url is string {
  return (
    typeof url === "string" &&
    /^https?:\/\//i.test(url) &&
    !isPlaceholderPhoto(url) &&
    catalogPhotoKeyOf(url) === null
  );
}

/** Jalankan `fn` untuk tiap item dengan batas konkurensi. */
export async function mapWithConcurrency<T, R>(
  items: readonly T[],
  limit: number,
  fn: (item: T, index: number) => Promise<R>,
): Promise<R[]> {
  const out = new Array<R>(items.length);
  let next = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) {
      const i = next++;
      out[i] = await fn(items[i], i);
    }
  });
  await Promise.all(workers);
  return out;
}
