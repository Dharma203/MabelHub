import { NextResponse } from "next/server";

import { toObjectId } from "@/lib/api-helpers";
import { assertLoggedIn } from "@/lib/auth-server";
import clientPromise, { getDbName } from "@/lib/mongodb";
import { SUPPLIER_HISTORY_COLLECTION, type SupplierHistoryDoc } from "@/lib/supplier-history";

type Ctx = { params: Promise<{ id: string }> };

const MAX_VERSIONS = 200;

export async function GET(req: Request, { params }: Ctx) {
  const gate = assertLoggedIn(req);
  if (!gate.ok) {
    return NextResponse.json({ error: gate.error }, { status: gate.status });
  }

  const { id } = await params;
  if (!toObjectId(id)) {
    return NextResponse.json({ error: "ID supplier tidak valid" }, { status: 400 });
  }

  try {
    const client = await clientPromise;
    const db = client.db(getDbName());
    const data = await db
      .collection<SupplierHistoryDoc>(SUPPLIER_HISTORY_COLLECTION)
      .find({ supplierId: id }, { projection: { _id: 0 } })
      .sort({ version: -1 })
      .limit(MAX_VERSIONS)
      .toArray();
    return NextResponse.json({ data });
  } catch {
    return NextResponse.json({ error: "Gagal mengambil riwayat vendor" }, { status: 500 });
  }
}
