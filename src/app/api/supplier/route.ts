import { NextResponse } from "next/server";

import { assertLoggedIn, assertRole } from "@/lib/auth-server";
import clientPromise, { getDbName } from "@/lib/mongodb";
import { ensureSupplierIndexes } from "@/lib/supplier-indexes";
import { pickSupplierFields, recordSupplierHistory } from "@/lib/supplier-history";
import {
  SUPPLIER_COLLECTION,
  buildSupplierFilter,
  isDuplicateKeyError,
  normalizeSupplierInput,
  parseSupplierListQuery,
  supplierActor,
  type SupplierDoc,
} from "@/lib/supplier";

const LIST_PROJECTION = {
  perusahaan: 1,
  name: 1,
  tahun: 1,
  sumber: 1,
  link_sumber: 1,
  kategori: 1,
  pic_name: 1,
  no_telepon: 1,
  alamat: 1,
  is_top: 1,
  tahun_top: 1,
  created_at: 1,
  created_by: 1,
  updated_at: 1,
  updated_by: 1,
} as const;

export async function GET(req: Request) {
  const gate = assertLoggedIn(req);
  if (!gate.ok) {
    return NextResponse.json({ error: gate.error }, { status: gate.status });
  }

  try {
    const query = parseSupplierListQuery(new URL(req.url).searchParams);
    const client = await clientPromise;
    const db = client.db(getDbName());
    await ensureSupplierIndexes(db);

    const col = db.collection<SupplierDoc>(SUPPLIER_COLLECTION);
    const filter = buildSupplierFilter(query);
    const total = await col.countDocuments(filter);
    const totalPages = Math.max(1, Math.ceil(total / query.pageSize));
    const page = Math.min(query.page, totalPages);

    const data = await col
      .find(filter, { projection: LIST_PROJECTION })
      .sort({ [query.sort]: query.dir === "asc" ? 1 : -1, _id: 1 })
      .skip((page - 1) * query.pageSize)
      .limit(query.pageSize)
      .toArray();

    return NextResponse.json({
      data,
      pagination: { page, pageSize: query.pageSize, total, totalPages },
    });
  } catch {
    return NextResponse.json(
      { error: "Gagal mengambil data supplier" },
      { status: 500 },
    );
  }
}

// Admin Specialist dan Leader menambah vendor dari detail request; mengubah/menghapus tetap Superadmin.
export async function POST(req: Request) {
  const gate = assertRole(req, ["SUPERADMIN", "ADMIN", "ADMIN_SPECIALIST", "LEADER_SALES", "LEADER_SPECIALIST"]);
  if (!gate.ok) {
    return NextResponse.json({ error: gate.error }, { status: gate.status });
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

    const now = new Date();
    const by = supplierActor(gate.session);
    const doc: SupplierDoc = {
      ...fields,
      created_at: now,
      created_by: by,
      updated_at: now,
      updated_by: by,
      deleted_at: null,
      deleted_by: null,
    };

    const result = await db
      .collection<SupplierDoc>(SUPPLIER_COLLECTION)
      .insertOne(doc);
    await recordSupplierHistory(db, {
      supplierId: String(result.insertedId),
      action: "create",
      changed: [],
      snapshot: pickSupplierFields(fields),
      by,
    });

    return NextResponse.json(
      { ok: true, data: { ...doc, _id: result.insertedId } },
      { status: 201 },
    );
  } catch (error) {
    if (isDuplicateKeyError(error)) {
      return NextResponse.json(
        { error: "Supplier dengan perusahaan, vendor, dan tahun itu sudah ada" },
        { status: 409 },
      );
    }
    return NextResponse.json(
      { error: "Gagal menyimpan supplier" },
      { status: 500 },
    );
  }
}
