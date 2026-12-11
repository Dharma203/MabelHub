import { NextResponse } from "next/server";
import clientPromise, { getDbName } from "@/lib/mongodb";
import { assertSuperadmin } from "@/lib/auth-server";
import { renameSubCategory } from "@/lib/rename-sub-category";

export async function POST(req: Request) {
  const gate = assertSuperadmin(req);
  if (!gate.ok) {
    return NextResponse.json({ error: gate.error }, { status: gate.status });
  }
  try {
    const body = await req.json().catch(() => ({}));
    const db = (await clientPromise).db(getDbName());
    const result = await renameSubCategory(db, String(body?.from ?? ""), String(body?.to ?? ""));
    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }
    return NextResponse.json({ data: result });
  } catch {
    return NextResponse.json({ error: "Gagal mengganti nama sub kategori" }, { status: 500 });
  }
}
