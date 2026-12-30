import { NextResponse } from "next/server";

import { assertRole } from "@/lib/auth-server";
import { KONTRAK_ROLES } from "@/lib/kontrak";
import { listKontrak } from "@/lib/kontrak-store";
import clientPromise, { getDbName } from "@/lib/mongodb";

export async function GET(req: Request) {
  const gate = assertRole(req, KONTRAK_ROLES);
  if (!gate.ok) return NextResponse.json({ error: gate.error }, { status: gate.status });

  try {
    const db = (await clientPromise).db(getDbName());
    return NextResponse.json({ data: await listKontrak(db, gate.session) });
  } catch (e) {
    console.error("Gagal memuat kontrak", e);
    return NextResponse.json({ error: "Gagal memuat kontrak" }, { status: 500 });
  }
}
