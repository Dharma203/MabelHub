import { NextResponse } from "next/server";
import { assertLoggedIn } from "@/lib/auth-server";
import { findCatalogPhotoObjectKey } from "@/lib/katalog-photo-store";
import clientPromise, { getDbName } from "@/lib/mongodb";
import { getStorage } from "@/lib/storage";

export const runtime = "nodejs";

const fail = (error: string, status: number) => NextResponse.json({ error }, { status });

/** Arahkan ke signed URL foto katalog. Login dijaga middleware; foto produk tidak sensitif. */
export async function GET(req: Request) {
  const auth = assertLoggedIn(req);
  if (!auth.ok) return fail(auth.error, auth.status);

  try {
    const query = new URL(req.url).searchParams;
    const db = (await clientPromise).db(getDbName());
    const objectKey = await findCatalogPhotoObjectKey(
      db,
      query.get("key") ?? "",
      query.get("size") === "thumb" ? "thumb" : "full",
    );
    if (!objectKey) return fail("Foto tidak ditemukan", 404);

    const { url, expiresAt } = await getStorage().getSignedUrl(objectKey);
    // proxy=1: bytes lewat server supaya form bisa membaca gambar tanpa CORS bucket (foto jadi milik request).
    if (query.get("proxy") === "1") {
      const upstream = await fetch(url);
      if (!upstream.ok) return fail("Foto tidak ditemukan", 404);
      return new Response(upstream.body, {
        headers: { "Content-Type": upstream.headers.get("content-type") ?? "image/webp", "Cache-Control": "private, max-age=300" },
      });
    }
    // Browser boleh memakai ulang redirect selama signed URL-nya masih hidup.
    const maxAge = Math.max(0, Math.floor((expiresAt - Date.now()) / 1000) - 60);
    return new Response(null, { status: 302, headers: { Location: url, "Cache-Control": `private, max-age=${maxAge}` } });
  } catch (error) {
    console.error("Gagal menyajikan foto katalog:", error);
    return fail("Gagal memuat foto", 500);
  }
}
