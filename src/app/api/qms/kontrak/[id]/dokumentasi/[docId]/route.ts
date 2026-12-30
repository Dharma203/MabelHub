import { NextResponse } from "next/server";
import { ObjectId, type Db } from "mongodb";

import { assertRole } from "@/lib/auth-server";
import { KONTRAK_ROLES } from "@/lib/kontrak";
import { listKontrak } from "@/lib/kontrak-store";
import clientPromise, { getDbName } from "@/lib/mongodb";
import { PROCUREMENT_COLLECTION, type Procurement } from "@/lib/procurement";
import { getStorage } from "@/lib/storage";

export const runtime = "nodejs";

type Context = { params: Promise<{ id: string; docId: string }> };

const fail = (error: string, status: number) => NextResponse.json({ error }, { status });

/** File dokumentasi pada kontrak yang boleh dilihat sesi ini; selain itu 404. */
async function findDoc(req: Request, { params }: Context) {
  const gate = assertRole(req, KONTRAK_ROLES);
  if (!gate.ok) return fail(gate.error, gate.status);
  const { id, docId } = await params;
  if (!ObjectId.isValid(id)) return fail("File tidak ditemukan", 404);
  const db: Db = (await clientPromise).db(getDbName());
  const col = db.collection<Procurement>(PROCUREMENT_COLLECTION);
  const filter = { _id: new ObjectId(id) };
  if ((await listKontrak(db, gate.session, filter)).length === 0) return fail("File tidak ditemukan", 404);
  const doc = (await col.findOne(filter))?.projectDocumentations?.find((d) => d.docId === docId);
  return doc ? { col, filter, doc } : fail("File tidak ditemukan", 404);
}

/** Isi file diteruskan lewat aplikasi; `?download=1` mengunduh dengan nama aslinya. */
export async function GET(req: Request, context: Context) {
  try {
    const found = await findDoc(req, context);
    if (found instanceof Response) return found;
    const { key, name, contentType } = found.doc;
    const { url } = await getStorage().getSignedUrl(key);
    // URL relatif (driver local) masih melewati middleware, jadi butuh cookie login.
    const init = url.startsWith("/") ? { headers: { cookie: req.headers.get("cookie") ?? "" } } : undefined;
    const upstream = await fetch(new URL(url, req.url), init);
    if (!upstream.ok) return fail("File tidak dapat dimuat", upstream.status === 404 ? 404 : 502);
    const disposition = new URL(req.url).searchParams.has("download") ? "attachment" : "inline";
    return new Response(upstream.body, {
      headers: {
        "Content-Type": contentType,
        "Content-Disposition": `${disposition}; filename*=UTF-8''${encodeURIComponent(name)}`,
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (e) {
    console.error("Gagal membuka dokumentasi proyek", e);
    return fail("Gagal membuka file", 500);
  }
}

export async function DELETE(req: Request, context: Context) {
  try {
    const found = await findDoc(req, context);
    if (found instanceof Response) return found;
    const { col, filter, doc } = found;
    await col.updateOne(filter, { $pull: { projectDocumentations: { docId: doc.docId } } });
    await getStorage().delete(doc.key).catch((e) => console.error("Gagal menghapus file dokumentasi", e));
    return NextResponse.json({ ok: true });
  } catch (e) {
    console.error("Gagal menghapus dokumentasi proyek", e);
    return fail("Gagal menghapus file", 500);
  }
}
