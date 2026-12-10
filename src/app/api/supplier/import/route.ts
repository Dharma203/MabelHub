import { NextResponse } from "next/server";
import type { AnyBulkWriteOperation } from "mongodb";

import { assertSuperadmin } from "@/lib/auth-server";
import clientPromise, { getDbName } from "@/lib/mongodb";
import { ensureSupplierIndexes } from "@/lib/supplier-indexes";
import {
  SUPPLIER_COLLECTION,
  SUPPLIER_MAX_IMPORT_ROWS,
  isDuplicateKeyError,
  normalizeSupplierInput,
  supplierActor,
  type SupplierDoc,
} from "@/lib/supplier";

type RowError = { row: number; error: string };

/**
 * Impor massal bersifat upsert: kunci identitas = perusahaan + vendor + tahun,
 * sama dengan unique index koleksi. Baris duplikat di dalam file dilebur.
 */
export async function POST(req: Request) {
  const gate = assertSuperadmin(req);
  if (!gate.ok) {
    return NextResponse.json({ error: gate.error }, { status: gate.status });
  }

  const body: unknown = await req.json().catch(() => ({}));
  const items =
    body && typeof body === "object" && "items" in body ? body.items : undefined;

  if (!Array.isArray(items) || items.length === 0) {
    return NextResponse.json(
      { error: "Daftar supplier yang akan diimpor tidak boleh kosong" },
      { status: 400 },
    );
  }
  if (items.length > SUPPLIER_MAX_IMPORT_ROWS) {
    return NextResponse.json(
      { error: `Maksimal ${SUPPLIER_MAX_IMPORT_ROWS} supplier per proses impor` },
      { status: 400 },
    );
  }

  const now = new Date();
  const by = supplierActor(gate.session);
  const ops: AnyBulkWriteOperation<SupplierDoc>[] = [];
  const errors: RowError[] = [];
  const indexes = new Map<string, number>();

  items.forEach((item, index) => {
    const { fields, errors: rowErrors } = normalizeSupplierInput(item);
    if (rowErrors.length > 0) {
      errors.push({ row: index + 1, error: rowErrors.join(", ") });
      return;
    }

    const key = `${fields.perusahaan}\u0000${fields.name}\u0000${fields.tahun}`;
    const existing = indexes.get(key);
    const op: AnyBulkWriteOperation<SupplierDoc> = {
      updateOne: {
        filter: {
          perusahaan: fields.perusahaan,
          name: fields.name,
          tahun: fields.tahun,
        },
        update: {
          $set: {
            ...fields,
            updated_at: now,
            updated_by: by,
            deleted_at: null,
            deleted_by: null,
          },
          $setOnInsert: { created_at: now, created_by: by },
        },
        upsert: true,
      },
    };

    if (existing === undefined) {
      indexes.set(key, ops.length);
      ops.push(op);
    } else {
      ops[existing] = op;
    }
  });

  if (ops.length === 0) {
    return NextResponse.json(
      { error: "Tidak ada baris valid untuk diimpor", errors },
      { status: 400 },
    );
  }

  try {
    const client = await clientPromise;
    const db = client.db(getDbName());
    await ensureSupplierIndexes(db);

    const result = await db
      .collection<SupplierDoc>(SUPPLIER_COLLECTION)
      .bulkWrite(ops, { ordered: false });

    return NextResponse.json({
      ok: true,
      inserted: result.upsertedCount,
      updated: result.matchedCount,
      failed: errors.length,
      errors,
    });
  } catch (error) {
    if (isDuplicateKeyError(error)) {
      return NextResponse.json(
        { error: "File berisi supplier ganda. Periksa kembali lalu ulangi." },
        { status: 409 },
      );
    }
    return NextResponse.json(
      { error: "Gagal memproses impor supplier" },
      { status: 500 },
    );
  }
}
