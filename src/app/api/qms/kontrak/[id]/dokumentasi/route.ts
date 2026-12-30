import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { ObjectId } from "mongodb";

import { assertRole } from "@/lib/auth-server";
import { KONTRAK_ROLES, MAX_DOC_BYTES, detectDocType, safeFileName, type ProjectDocumentation } from "@/lib/kontrak";
import { listKontrak } from "@/lib/kontrak-store";
import clientPromise, { getDbName } from "@/lib/mongodb";
import { PROCUREMENT_COLLECTION, type Procurement } from "@/lib/procurement";
import { getStorage } from "@/lib/storage";

export const runtime = "nodejs";

const fail = (error: string, status: number) => NextResponse.json({ error }, { status });
const TOO_BIG = "Ukuran file maksimal 2 MB";

/** Unggah satu file dokumentasi proyek (field `file`). */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const gate = assertRole(req, KONTRAK_ROLES);
  if (!gate.ok) return fail(gate.error, gate.status);
  // Sisa 64 KB untuk pembungkus multipart.
  if (Number(req.headers.get("content-length") ?? 0) > MAX_DOC_BYTES + 64 * 1024) return fail(TOO_BIG, 413);

  const file = (await req.formData().catch(() => null))?.get("file");
  if (!(file instanceof File) || file.size === 0) return fail("File wajib dikirim", 400);
  if (file.size > MAX_DOC_BYTES) return fail(TOO_BIG, 413);
  const bytes = Buffer.from(await file.arrayBuffer());
  const contentType = detectDocType(file.name, bytes);
  if (!contentType) return fail("File harus berupa gambar (JPG, PNG, WebP), PDF, Word, atau Excel", 400);

  try {
    const { id } = await params;
    if (!ObjectId.isValid(id)) return fail("Kontrak tidak ditemukan", 404);
    const db = (await clientPromise).db(getDbName());
    const filter = { _id: new ObjectId(id) };
    if ((await listKontrak(db, gate.session, filter)).length === 0) return fail("Kontrak tidak ditemukan", 404);

    const docId = randomUUID();
    const key = `kontrak-dokumentasi/${id}/${docId}/${safeFileName(file.name)}`;
    const doc: ProjectDocumentation = {
      docId,
      name: file.name,
      key,
      url: `/api/qms/kontrak/${id}/dokumentasi/${docId}`,
      contentType,
      size: file.size,
      uploadedAt: new Date(),
      uploadedBy: { userId: gate.session.userId, name: gate.session.fullName || gate.session.username },
    };
    await getStorage().put(key, bytes, contentType);
    try {
      await db.collection<Procurement>(PROCUREMENT_COLLECTION).updateOne(filter, { $push: { projectDocumentations: doc } });
    } catch (e) {
      await getStorage().delete(key).catch(() => undefined);
      throw e;
    }
    return NextResponse.json({ data: { docId } }, { status: 201 });
  } catch (e) {
    console.error("Gagal mengunggah dokumentasi proyek", e);
    return fail("Gagal mengunggah file, coba lagi", 500);
  }
}
