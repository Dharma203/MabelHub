import { NextResponse } from "next/server";

import { assertRole } from "@/lib/auth-server";
import clientPromise, { getDbName } from "@/lib/mongodb";
import { QUOTATION_COMPANIES } from "@/lib/quotation";
import { PROPOSAL_ROLES } from "@/lib/sales-proposal";
import { TTD_COLLECTION, type TtdDoc } from "@/lib/ttd";
import { streamTtdImage } from "@/lib/ttd-image";

export const runtime = "nodejs";

/**
 * Tanda tangan penanda tangan (`?userId=`) untuk perusahaan penerbit, dari Manajemen TTD.
 * Belum ada datanya = 404, dan surat dicetak tanpa tanda tangan.
 */
export async function GET(req: Request, { params }: { params: Promise<{ company: string }> }) {
  const auth = assertRole(req, PROPOSAL_ROLES);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });

  const { company } = await params;
  const match = QUOTATION_COMPANIES.find((c) => c.key === company);
  if (!match) return NextResponse.json({ error: "Penyedia tidak dikenal" }, { status: 404 });

  const userId = new URL(req.url).searchParams.get("userId") ?? "";
  if (!/^[0-9a-f]{24}$/i.test(userId)) return NextResponse.json({ error: "Tanda tangan belum tersedia" }, { status: 404 });

  const db = (await clientPromise).db(getDbName());
  const doc = await db.collection<TtdDoc>(TTD_COLLECTION).findOne({ userId, perusahaan: match.key });
  if (!doc) return NextResponse.json({ error: "Tanda tangan belum tersedia" }, { status: 404 });
  return streamTtdImage(doc.fotoKey, doc.contentType, req.url);
}
