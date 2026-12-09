import { NextResponse } from "next/server";

import { toObjectId } from "@/lib/api-helpers";
import { assertSuperadmin } from "@/lib/auth-server";
import clientPromise, { getDbName } from "@/lib/mongodb";
import { ensureSupplierIndexes } from "@/lib/supplier-indexes";
import {
  SUPPLIER_COLLECTION,
  isDuplicateKeyError,
  normalizeSupplierInput,
  supplierActor,
  type SupplierDoc,
} from "@/lib/supplier";

type Ctx = { params: Promise<{ id: string }> };

export async function PUT(req: Request, { params }: Ctx) {
  const gate = assertSuperadmin(req);
  if (!gate.ok) {
    return NextResponse.json({ error: gate.error }, { status: gate.status });
  }

  const { id } = await params;
  const objectId = toObjectId(id);
  if (!objectId) {
    return NextResponse.json({ error: "ID supplier tidak valid" }, { status: 400 });
  }

  const body = await req.json().catch(() => ({}));
  const { fields, errors } = normalizeSupplierInput(body);
  if (errors.length > 0) {
    return NextResponse.json({ error: errors[0] }, { status: 400 });
  }

  try {
    const client = await clientPromise;
    const db = client.db(getDbName());
    await ensureSupplierIndexes(db);

    const result = await db.collection<SupplierDoc>(SUPPLIER_COLLECTION).updateOne(
      { _id: objectId, deleted_at: null },
      {
        $set: {
          ...fields,
          updated_at: new Date(),
          updated_by: supplierActor(gate.session),
        },
      },
    );

    if (result.matchedCount === 0) {
      return NextResponse.json({ error: "Supplier tidak ditemukan" }, { status: 404 });
    }

    return NextResponse.json({ ok: true });
  } catch (error) {
    if (isDuplicateKeyError(error)) {
      return NextResponse.json(
        { error: "Supplier dengan perusahaan, vendor, dan tahun itu sudah ada" },
        { status: 409 },
      );
    }
    return NextResponse.json(
      { error: "Gagal memperbarui supplier" },
      { status: 500 },
    );
  }
}

export async function DELETE(req: Request, { params }: Ctx) {
  const gate = assertSuperadmin(req);
  if (!gate.ok) {
    return NextResponse.json({ error: gate.error }, { status: gate.status });
  }

  const { id } = await params;
  const objectId = toObjectId(id);
  if (!objectId) {
    return NextResponse.json({ error: "ID supplier tidak valid" }, { status: 400 });
  }

  try {
    const client = await clientPromise;
    const db = client.db(getDbName());
    await ensureSupplierIndexes(db);

    const now = new Date();
    const result = await db.collection<SupplierDoc>(SUPPLIER_COLLECTION).updateOne(
      { _id: objectId, deleted_at: null },
      {
        $set: {
          deleted_at: now,
          deleted_by: supplierActor(gate.session),
          updated_at: now,
          updated_by: supplierActor(gate.session),
        },
      },
    );

    if (result.matchedCount === 0) {
      return NextResponse.json({ error: "Supplier tidak ditemukan" }, { status: 404 });
    }

    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json(
      { error: "Gagal menghapus supplier" },
      { status: 500 },
    );
  }
}
