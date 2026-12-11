import { NextResponse } from "next/server";

import {
  ADMIN_MAPPING_COLLECTION,
  normalizeAdminMappingInput,
  type AdminMappingDoc,
} from "@/lib/admin-specialist-mapping";
import { assertSuperadmin } from "@/lib/auth-server";
import clientPromise, { getDbName } from "@/lib/mongodb";
import { supplierActor as actorOf } from "@/lib/supplier";

type Context = { params: Promise<{ userId: string }> };

export async function PUT(req: Request, { params }: Context) {
  const gate = assertSuperadmin(req);
  if (!gate.ok) {
    return NextResponse.json({ error: gate.error }, { status: gate.status });
  }

  const { userId } = await params;
  const body = await req.json().catch(() => ({}));
  const { fields, errors } = normalizeAdminMappingInput({ ...body, userId });
  if (errors.length > 0) {
    return NextResponse.json({ error: errors[0] }, { status: 400 });
  }

  try {
    const client = await clientPromise;
    const db = client.db(getDbName());
    const result = await db.collection<AdminMappingDoc>(ADMIN_MAPPING_COLLECTION).updateOne(
      { userId },
      {
        $set: {
          spesialisasiUtama: fields.spesialisasiUtama,
          otherSpesialisasi: fields.otherSpesialisasi,
          updated_at: new Date(),
          updated_by: actorOf(gate.session),
        },
      },
    );
    if (result.matchedCount === 0) {
      return NextResponse.json({ error: "Mapping tidak ditemukan" }, { status: 404 });
    }
    return NextResponse.json({ ok: true, data: fields });
  } catch {
    return NextResponse.json({ error: "Gagal menyimpan mapping" }, { status: 500 });
  }
}

export async function DELETE(req: Request, { params }: Context) {
  const gate = assertSuperadmin(req);
  if (!gate.ok) {
    return NextResponse.json({ error: gate.error }, { status: gate.status });
  }

  const { userId } = await params;
  try {
    const client = await clientPromise;
    const db = client.db(getDbName());
    const result = await db.collection(ADMIN_MAPPING_COLLECTION).deleteOne({ userId });
    if (result.deletedCount === 0) {
      return NextResponse.json({ error: "Mapping tidak ditemukan" }, { status: 404 });
    }
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ error: "Gagal menghapus mapping" }, { status: 500 });
  }
}
