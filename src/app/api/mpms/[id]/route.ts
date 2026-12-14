import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { ObjectId } from "mongodb";

import { assertRole } from "@/lib/auth-server";
import clientPromise, { getDbName } from "@/lib/mongodb";
import {
  PROCUREMENT_COLLECTION,
  PROCUREMENT_ROLES,
  applyAction,
  computeCosting,
  type Procurement,
} from "@/lib/procurement";
import { SUPPLIER_COLLECTION, type SupplierDoc } from "@/lib/supplier";

type Context = { params: Promise<{ id: string }> };

const notFound = () => NextResponse.json({ error: "Pengadaan tidak ditemukan" }, { status: 404 });

const present = (id: string, doc: Procurement) => ({ ...doc, _id: id, costing: computeCosting(doc) });

export async function GET(req: Request, { params }: Context) {
  const gate = assertRole(req, PROCUREMENT_ROLES);
  if (!gate.ok) return NextResponse.json({ error: gate.error }, { status: gate.status });

  try {
    const { id } = await params;
    if (!ObjectId.isValid(id)) return notFound();
    const client = await clientPromise;
    const col = client.db(getDbName()).collection<Procurement>(PROCUREMENT_COLLECTION);
    const doc = await col.findOne({ _id: new ObjectId(id) });
    if (!doc) return notFound();
    return NextResponse.json({ data: present(id, doc) });
  } catch (e) {
    console.error("Gagal memuat pengadaan", e);
    return NextResponse.json({ error: "Gagal memuat pengadaan" }, { status: 500 });
  }
}

export async function PATCH(req: Request, { params }: Context) {
  const gate = assertRole(req, PROCUREMENT_ROLES);
  if (!gate.ok) return NextResponse.json({ error: gate.error }, { status: gate.status });

  try {
    const { id } = await params;
    if (!ObjectId.isValid(id)) return notFound();
    const body = await req.json().catch(() => null);
    if (!body || typeof body !== "object") {
      return NextResponse.json({ error: "Data tidak valid" }, { status: 400 });
    }

    const client = await clientPromise;
    const db = client.db(getDbName());
    const col = db.collection<Procurement>(PROCUREMENT_COLLECTION);
    const current = await col.findOne({ _id: new ObjectId(id) });
    if (!current) return notFound();

    let supplierName: string | undefined;
    if (body.action === "setOffer" && typeof body.supplierId === "string" && ObjectId.isValid(body.supplierId)) {
      const supplier = await db
        .collection<SupplierDoc>(SUPPLIER_COLLECTION)
        .findOne({ _id: new ObjectId(body.supplierId), deleted_at: null });
      supplierName = supplier?.name;
    }

    const result = applyAction(current, body, {
      by: gate.session.fullName || gate.session.username || "Unknown",
      now: new Date(),
      newId: randomUUID,
      supplierName,
    });
    if (!result.ok) return NextResponse.json({ error: result.error }, { status: result.status });

    const next: Procurement & { _id?: unknown } = { ...result.doc, version: current.version + 1 };
    delete next._id;
    const { matchedCount } = await col.updateOne(
      { _id: new ObjectId(id), version: current.version },
      { $set: next },
    );
    if (matchedCount === 0) {
      return NextResponse.json(
        { error: "Data sudah diubah pengguna lain. Muat ulang lalu coba lagi" },
        { status: 409 },
      );
    }
    return NextResponse.json({ data: present(id, next) });
  } catch (e) {
    console.error("Gagal menyimpan pengadaan", e);
    return NextResponse.json({ error: "Gagal menyimpan perubahan" }, { status: 500 });
  }
}
