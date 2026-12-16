import { ObjectId } from "mongodb";
import { NextResponse } from "next/server";

import { assertSuperadmin } from "@/lib/auth-server";
import clientPromise, { getDbName } from "@/lib/mongodb";
import { getStorage } from "@/lib/storage";
import { isDuplicateKeyError, supplierActor } from "@/lib/supplier";
import { newTtdKey } from "@/lib/ttd-store";
import { MAX_TTD_BYTES, TTD_COLLECTION, detectSignatureImage, normalizeTtdInput, type TtdDoc } from "@/lib/ttd";

export const runtime = "nodejs";

const fail = (error: string, status: number) => NextResponse.json({ error }, { status });

/** Ubah user/perusahaan, dan ganti gambar bila `file` dikirim. */
export async function PUT(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const gate = assertSuperadmin(req);
  if (!gate.ok) return fail(gate.error, gate.status);
  const { id } = await params;
  if (!ObjectId.isValid(id)) return fail("ID tidak valid", 400);

  const form = await req.formData().catch(() => null);
  if (!form) return fail("Data tidak valid", 400);
  const { fields, errors } = normalizeTtdInput({ userId: form.get("userId"), perusahaan: form.get("perusahaan") });
  if (errors.length > 0) return fail(errors[0], 400);

  let upload: { bytes: Buffer; type: NonNullable<ReturnType<typeof detectSignatureImage>> } | null = null;
  const file = form.get("file");
  if (file instanceof Blob && file.size > 0) {
    if (file.size > MAX_TTD_BYTES) return fail("Ukuran file TTD maksimal 2 MB", 413);
    const bytes = Buffer.from(await file.arrayBuffer());
    const type = detectSignatureImage(bytes);
    if (!type) return fail("File TTD harus berupa gambar PNG, JPG, atau WebP", 400);
    upload = { bytes, type };
  }

  try {
    const db = (await clientPromise).db(getDbName());
    const col = db.collection<TtdDoc>(TTD_COLLECTION);
    const existing = await col.findOne({ _id: new ObjectId(id) } as never);
    if (!existing) return fail("Data TTD tidak ditemukan", 404);
    if (!(await db.collection("users").findOne({ _id: new ObjectId(fields.userId) }, { projection: { _id: 1 } }))) {
      return fail("User tidak ditemukan", 400);
    }

    const set: Partial<TtdDoc> = { ...fields, updated_at: new Date(), updated_by: supplierActor(gate.session) };
    let newKey: string | null = null;
    if (upload) {
      newKey = newTtdKey(upload.type.extension);
      await getStorage().put(newKey, upload.bytes, upload.type.contentType);
      set.fotoKey = newKey;
      set.contentType = upload.type.contentType;
    }
    try {
      await col.updateOne({ _id: new ObjectId(id) } as never, { $set: set });
    } catch (e) {
      if (newKey) await getStorage().delete(newKey).catch(() => undefined);
      if (isDuplicateKeyError(e)) return fail("TTD untuk user dan perusahaan itu sudah ada", 409);
      throw e;
    }
    if (newKey) await getStorage().delete(existing.fotoKey).catch((e) => console.error("Gagal menghapus TTD lama", e));
    return NextResponse.json({ ok: true });
  } catch (e) {
    console.error("Gagal mengubah TTD", e);
    return fail("Gagal mengubah TTD", 500);
  }
}

export async function DELETE(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const gate = assertSuperadmin(req);
  if (!gate.ok) return fail(gate.error, gate.status);
  const { id } = await params;
  if (!ObjectId.isValid(id)) return fail("ID tidak valid", 400);
  try {
    const db = (await clientPromise).db(getDbName());
    const col = db.collection<TtdDoc>(TTD_COLLECTION);
    const doc = await col.findOne({ _id: new ObjectId(id) } as never);
    if (!doc) return fail("Data TTD tidak ditemukan", 404);
    await col.deleteOne({ _id: new ObjectId(id) } as never);
    await getStorage().delete(doc.fotoKey).catch((e) => console.error("Gagal menghapus file TTD", e));
    return NextResponse.json({ ok: true });
  } catch (e) {
    console.error("Gagal menghapus TTD", e);
    return fail("Gagal menghapus TTD", 500);
  }
}
