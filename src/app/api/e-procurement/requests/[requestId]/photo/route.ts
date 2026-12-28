import { NextResponse } from "next/server";
import clientPromise, { getDbName } from "@/lib/mongodb";
import { assertLoggedIn } from "@/lib/auth-server";
import { canViewRequest } from "@/lib/eproc-access";
import type { PhotoKeys } from "@/lib/eproc-photos";
import { getStorage } from "@/lib/storage";

export const runtime = "nodejs";

const fail = (error: string, status: number) => NextResponse.json({ error }, { status });

/** Cek hak akses, lalu arahkan ke signed URL foto. Tidak membaca object dari storage. */
export async function GET(
  req: Request,
  { params }: { params: Promise<{ requestId: string }> },
) {
  const auth = assertLoggedIn(req);
  if (!auth.ok) return fail(auth.error, auth.status);

  const { requestId } = await params;
  const query = new URL(req.url).searchParams;
  const db = (await clientPromise).db(getDbName());
  const doc = await db
    .collection<{ brandPhotoKeys?: Record<string, PhotoKeys>; adminPhotoKeys?: Record<string, PhotoKeys> }>("eproc_requests")
    .findOne(
      { requestId: decodeURIComponent(requestId) },
      {
        projection: {
          _id: 0, brandPhotoKeys: 1, adminPhotoKeys: 1, createdBy: 1, assignedTo: 1, items: 1,
          claims: 1, statusUsulan: 1, tanggalSubmit: 1,
        },
      },
    );
  if (!doc) return fail("Request tidak ditemukan", 404);
  if (!(await canViewRequest(db, auth.session, doc))) return fail("FORBIDDEN", 403);

  const source = query.get("scope") === "admin" ? doc.adminPhotoKeys : doc.brandPhotoKeys;
  const keys = source?.[query.get("brand") ?? ""];
  if (!keys) return fail("Foto tidak ditemukan", 404);

  const { url, expiresAt } = await getStorage().getSignedUrl(
    query.get("size") === "thumb" ? keys.thumbKey : keys.fotoKey,
  );
  // `proxy=1` meneruskan byte-nya supaya PDF di browser tidak terkena CORS bucket.
  if (query.get("proxy") === "1") {
    const upstream = await fetch(new URL(url, req.url));
    if (!upstream.ok) return fail("Foto tidak dapat dimuat", 502);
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
  return new Response(null, {
    status: 302,
    headers: { Location: url, "Cache-Control": `private, max-age=${maxAge}` },
  });
}
