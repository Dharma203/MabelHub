import { NextResponse } from "next/server";
import clientPromise, { getDbName } from "@/lib/mongodb";
import { assertLoggedIn } from "@/lib/auth-server";

export async function GET(req: Request) {
  const gate = assertLoggedIn(req);
  if (!gate.ok) {
    return NextResponse.json({ error: gate.error }, { status: gate.status });
  }

  const db = (await clientPromise).db(getDbName());
  const mappings = await db
    .collection<{ subKategori: string; group: string; aktif: boolean }>(
      "category_mappings",
    )
    .find({ aktif: true }, { projection: { _id: 0, subKategori: 1, group: 1 } })
    .sort({ group: 1, subKategori: 1 })
    .toArray();

  return NextResponse.json({ data: mappings });
}
