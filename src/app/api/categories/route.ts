import { NextResponse } from "next/server";
import clientPromise, { getDbName } from "@/lib/mongodb";
import { assertAdminOrSuperadmin, assertSuperadmin } from "@/lib/auth-server";
import { CATEGORY_COLLECTION, categoryKeys } from "@/lib/categories";
import { categoryLabel, toCategoryKey } from "@/lib/roles";

export async function GET(req: Request) {
  const gate = assertAdminOrSuperadmin(req);
  if (!gate.ok) {
    return NextResponse.json({ error: gate.error }, { status: gate.status });
  }
  const db = (await clientPromise).db(getDbName());
  const keys = await categoryKeys(db);
  return NextResponse.json({
    data: keys.map((key) => ({ key, label: categoryLabel(key) })),
  });
}

export async function POST(req: Request) {
  const gate = assertSuperadmin(req);
  if (!gate.ok) {
    return NextResponse.json({ error: gate.error }, { status: gate.status });
  }
  const body = await req.json().catch(() => ({}));
  const key = toCategoryKey(String(body?.name ?? ""));
  if (!key || key.length > 40) {
    return NextResponse.json(
      { error: "Nama kategori wajib diisi, maksimal 40 karakter" },
      { status: 400 },
    );
  }

  const db = (await clientPromise).db(getDbName());
  if ((await categoryKeys(db)).includes(key)) {
    return NextResponse.json({ error: "Kategori sudah ada" }, { status: 409 });
  }
  await db.collection(CATEGORY_COLLECTION).insertOne({ key, createdAt: new Date() });
  return NextResponse.json(
    { data: { key, label: categoryLabel(key) } },
    { status: 201 },
  );
}
