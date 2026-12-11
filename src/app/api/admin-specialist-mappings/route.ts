import { NextResponse } from "next/server";

import {
  ADMIN_MAPPING_COLLECTION,
  listAdminMappings,
  normalizeAdminMappingInput,
  parseAdminMappingListQuery,
  type AdminMappingDoc,
  type AdminMappingRow,
} from "@/lib/admin-specialist-mapping";
import { ensureAdminMappingIndexes, findSpecialistAdmins } from "@/lib/admin-specialist-mapping-store";
import { assertSuperadmin } from "@/lib/auth-server";
import clientPromise, { getDbName } from "@/lib/mongodb";
import { isDuplicateKeyError, supplierActor as actorOf } from "@/lib/supplier";

const DUPLICATE_MESSAGE = "Admin ini sudah punya mapping. Ubah mapping yang sudah ada.";

export async function GET(req: Request) {
  const gate = assertSuperadmin(req);
  if (!gate.ok) {
    return NextResponse.json({ error: gate.error }, { status: gate.status });
  }

  try {
    const query = parseAdminMappingListQuery(new URL(req.url).searchParams);
    const client = await clientPromise;
    const db = client.db(getDbName());
    await ensureAdminMappingIndexes(db);

    const [admins, docs] = await Promise.all([
      findSpecialistAdmins(db),
      db
        .collection<AdminMappingDoc>(ADMIN_MAPPING_COLLECTION)
        .find({}, { projection: { _id: 0 } })
        .toArray(),
    ]);
    const adminById = new Map(admins.map((a) => [a.userId, a]));

    const rows: AdminMappingRow[] = docs.map((doc) => {
      const admin = adminById.get(doc.userId);
      return {
        userId: doc.userId,
        spesialisasiUtama: doc.spesialisasiUtama,
        otherSpesialisasi: doc.otherSpesialisasi ?? [],
        fullName: admin?.fullName ?? "User tidak ditemukan",
        username: admin?.username ?? "",
        isActive: admin?.isActive ?? false,
        created_at: doc.created_at?.toISOString(),
        created_by_name: doc.created_by?.name ?? "",
        updated_at: doc.updated_at?.toISOString(),
        updated_by_name: doc.updated_by?.name ?? "",
      };
    });

    const mapped = new Set(docs.map((d) => d.userId));

    return NextResponse.json({
      ...listAdminMappings(rows, query),
      unmappedAdmins: admins.filter((a) => a.isActive && !mapped.has(a.userId)),
    });
  } catch {
    return NextResponse.json({ error: "Gagal mengambil data mapping" }, { status: 500 });
  }
}

export async function POST(req: Request) {
  const gate = assertSuperadmin(req);
  if (!gate.ok) {
    return NextResponse.json({ error: gate.error }, { status: gate.status });
  }

  const body = await req.json().catch(() => ({}));
  const { fields, errors } = normalizeAdminMappingInput(body);
  if (errors.length > 0) {
    return NextResponse.json({ error: errors[0] }, { status: 400 });
  }

  try {
    const client = await clientPromise;
    const db = client.db(getDbName());
    await ensureAdminMappingIndexes(db);

    const admins = await findSpecialistAdmins(db);
    if (!admins.some((a) => a.userId === fields.userId && a.isActive)) {
      return NextResponse.json({ error: "User harus Admin Specialist yang aktif" }, { status: 400 });
    }

    const col = db.collection<AdminMappingDoc>(ADMIN_MAPPING_COLLECTION);
    if (await col.findOne({ userId: fields.userId })) {
      return NextResponse.json({ error: DUPLICATE_MESSAGE }, { status: 409 });
    }

    const now = new Date();
    const by = actorOf(gate.session);
    await col.insertOne({ ...fields, created_at: now, created_by: by, updated_at: now, updated_by: by });

    return NextResponse.json({ ok: true, data: fields }, { status: 201 });
  } catch (error) {
    if (isDuplicateKeyError(error)) {
      return NextResponse.json({ error: DUPLICATE_MESSAGE }, { status: 409 });
    }
    return NextResponse.json({ error: "Gagal menyimpan mapping" }, { status: 500 });
  }
}
