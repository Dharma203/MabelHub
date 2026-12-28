import { NextResponse } from "next/server";
import { ObjectId } from "mongodb";

import { assertLoggedIn } from "@/lib/auth-server";
import clientPromise, { getDbName } from "@/lib/mongodb";
import { parseSalesSegments } from "@/lib/sales-segment";

/** Segmen (B2B/B2C/B2G) satu sales untuk menentukan harga katalog; tanpa `userId` = akun yang login. */
export async function GET(req: Request) {
  const auth = assertLoggedIn(req);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });

  const userId = new URL(req.url).searchParams.get("userId") || auth.session.userId;
  if (!ObjectId.isValid(userId)) return NextResponse.json({ error: "userId tidak valid" }, { status: 400 });

  try {
    const db = (await clientPromise).db(getDbName());
    const user = await db.collection("users").findOne({ _id: new ObjectId(userId) }, { projection: { roleSegmen: 1 } });
    return NextResponse.json({ roleSegmen: parseSalesSegments(user?.roleSegmen) });
  } catch (e) {
    console.error("Gagal memuat segmen sales", e);
    return NextResponse.json({ error: "Gagal memuat segmen sales" }, { status: 500 });
  }
}
