import { getStorage } from "@/lib/storage";

/** Teruskan gambar TTD dari storage (S3/local) lewat aplikasi, supaya URL storage tidak dibuka ke klien. */
export async function streamTtdImage(key: string, contentType: string, requestUrl: string): Promise<Response> {
  const { url } = await getStorage().getSignedUrl(key);
  const upstream = await fetch(new URL(url, requestUrl));
  // File hilang di storage sama dengan belum ada TTD: surat tetap dicetak tanpa tanda tangan.
  if (upstream.status === 404) return Response.json({ error: "Tanda tangan belum tersedia" }, { status: 404 });
  if (!upstream.ok) return Response.json({ error: "Gambar tanda tangan tidak dapat dimuat" }, { status: 502 });
  return new Response(upstream.body, { headers: { "Content-Type": contentType, "Cache-Control": "private, no-store" } });
}
