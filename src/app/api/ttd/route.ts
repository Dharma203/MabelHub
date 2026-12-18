import { ObjectId } from "mongodb";
import { NextResponse } from "next/server";

import { assertSuperadmin } from "@/lib/auth-server";
import clientPromise, { getDbName } from "@/lib/mongodb";
import { getStorage } from "@/lib/storage";
import { supplierActor, isDuplicateKeyError } from "@/lib/supplier";
import {
  MAX_TTD_BYTES,
  TTD_COLLECTION,
  detectSignatureImage,
  normalizeTtdInput,
  type TtdDoc,
} from "@/lib/ttd";
import { ensureTtdIndexes, newTtdKey } from "@/lib/ttd-store";

export const runtime = "nodejs";

const fail = (error: string, status: number) => NextResponse.json({ error }, { status });

export async function GET(req: Request) {
  const gate = assertSuperadmin(req);
  if (!gate.ok) return fail(gate.error, gate.status);
  try {
    const db = (await clientPromise).db(getDbName());
    await ensureTtdIndexes(db);
    const docs = await db.collection<TtdDoc>(TTD_COLLECTION).find({}).sort({ updated_at: -1 }).limit(500).toArray();
    const ids = docs.filter((d) => ObjectId.isValid(d.userId)).map((d) => new ObjectId(d.userId));
    const users = await db
      .collection("users")
      .find({ _id: { $in: ids } }, { projection: { fullName: 1, username: 1, role: 1 } })
      .toArray();
    const byId = new Map(users.map((u) => [String(u._id), u]));
    return NextResponse.json({
      data: docs.map((d) => {
        const u = byId.get(d.userId);
        return {
          _id: String(d._id),
          userId: d.userId,
          userName: u?.fullName || u?.username || "(user dihapus)",
          userRole: u?.role ?? "",
          perusahaan: d.perusahaan,
          imageUrl: `/api/ttd/${d._id}/image?v=${new Date(d.updated_at).getTime()}`,
          updated_at: d.updated_at,
          updated_by: d.updated_by?.name ?? "",
        };
      }),
    });
  } catch {
    return fail("Gagal mengambil data TTD", 500);
  }
}

export async function POST(req: Request) {
  const gate = assertSuperadmin(req);
  if (!gate.ok) return fail(gate.error, gate.status);

  const form = await req.formData().catch(() => null);
  if (!form) return fail("Data tidak valid", 400);
  const { fields, errors } = normalizeTtdInput({ userId: form.get("userId"), perusahaan: form.get("perusahaan") });
  if (errors.length > 0) return fail(errors[0], 400);
  const file = form.get("file");
  if (!(file instanceof Blob) || file.size === 0) return fail("File TTD wajib diunggah", 400);
  if (file.size > MAX_TTD_BYTES) return fail("Ukuran file TTD maksimal 2 MB", 413);
  const bytes = Buffer.from(await file.arrayBuffer());
  const type = detectSignatureImage(bytes);
  if (!type) return fail("File TTD harus berupa gambar PNG, JPG, atau WebP", 400);

  try {
    const db = (await clientPromise).db(getDbName());
    await ensureTtdIndexes(db);
    if (!(await db.collection("users").findOne({ _id: new ObjectId(fields.userId) }, { projection: { _id: 1 } }))) {
      return fail("User tidak ditemukan", 400);
    }
    const key = newTtdKey(type.extension);
    await getStorage().put(key, bytes, type.contentType);
    const now = new Date();
    const by = supplierActor(gate.session);
    const doc: TtdDoc = { ...fields, fotoKey: key, contentType: type.contentType, created_at: now, created_by: by, updated_at: now, updated_by: by };
    try {
      const result = await db.collection<TtdDoc>(TTD_COLLECTION).insertOne(doc);
      return NextResponse.json({ ok: true, data: { _id: String(result.insertedId) } }, { status: 201 });
    } catch (e) {
      await getStorage().delete(key).catch(() => undefined);
      if (isDuplicateKeyError(e)) return fail("TTD untuk user dan perusahaan itu sudah ada", 409);
      throw e;
    }
  } catch (e) {
    console.error("Gagal menyimpan TTD", e);
    return fail("Gagal menyimpan TTD", 500);
  }
}
