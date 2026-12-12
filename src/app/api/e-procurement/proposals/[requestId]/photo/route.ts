import { NextResponse } from "next/server";
import { assertLoggedIn } from "@/lib/auth-server";
import clientPromise, { getDbName } from "@/lib/mongodb";
import { getProposalPhotoObjectKey } from "@/lib/sales-proposal-store";
import { getStorage } from "@/lib/storage";

export const runtime = "nodejs";

const fail = (error: string, status: number) => NextResponse.json({ error }, { status });

/** Arahkan ke signed URL gambar usulan; `proxy=1` meneruskan byte-nya (untuk PDF di browser). */
export async function GET(req: Request, { params }: { params: Promise<{ requestId: string }> }) {
  const auth = assertLoggedIn(req);
  if (!auth.ok) return fail(auth.error, auth.status);

  try {
    const { requestId } = await params;
    const query = new URL(req.url).searchParams;
    const db = (await clientPromise).db(getDbName());
    const objectKey = await getProposalPhotoObjectKey(
      db,
      decodeURIComponent(requestId),
      query.get("key") ?? "",
      query.get("size") === "thumb" ? "thumb" : "full",
    );
    if (!objectKey) return fail("Gambar tidak ditemukan", 404);

    const { url, expiresAt } = await getStorage().getSignedUrl(objectKey);
    if (query.get("proxy") === "1") {
      const upstream = await fetch(new URL(url, req.url));
      if (!upstream.ok) return fail("Gambar tidak dapat dimuat", 502);
      return new Response(upstream.body, {
        headers: {
          "Content-Type": upstream.headers.get("content-type") ?? "application/octet-stream",
          "Cache-Control": "private, max-age=600",
          "X-Content-Type-Options": "nosniff",
        },
      });
    }
    // Browser boleh memakai ulang redirect selama signed URL-nya masih hidup.
    const maxAge = Math.max(0, Math.floor((expiresAt - Date.now()) / 1000) - 60);
    return new Response(null, { status: 302, headers: { Location: url, "Cache-Control": `private, max-age=${maxAge}` } });
  } catch (error) {
    console.error("Gagal menyajikan gambar usulan:", error);
    return fail("Gagal memuat gambar", 500);
  }
}
