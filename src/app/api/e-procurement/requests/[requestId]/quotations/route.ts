import { NextResponse } from "next/server";
import type { Db } from "mongodb";

import { assertAdminOrSuperadmin } from "@/lib/auth-server";
import clientPromise, { getDbName } from "@/lib/mongodb";
import { formatLetterNumber, groupQuotationItems, isIssuable, type QuotationCompany } from "@/lib/quotation";
import { ensureQuotationIndexes, getOrIssueQuotation } from "@/lib/quotation-store";

/**
 * Menerbitkan nomor surat untuk tiap penyedia yang layak. Idempoten: nomor yang
 * sudah ada dikembalikan apa adanya.
 */
export async function POST(
  req: Request,
  { params }: { params: Promise<{ requestId: string }> },
) {
  const auth = assertAdminOrSuperadmin(req);
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  try {
    const { requestId } = await params;
    const rid = decodeURIComponent(requestId);
    const client = await clientPromise;
    const db: Db = client.db(getDbName());

    const doc = await db.collection("eproc_requests").findOne({ requestId: rid });
    if (!doc) {
      return NextResponse.json({ error: "Request tidak ditemukan" }, { status: 404 });
    }

    const groups = groupQuotationItems(Array.isArray(doc.items) ? doc.items : []).filter(isIssuable);
    if (groups.length === 0) {
      return NextResponse.json(
        { error: "Belum ada barang Done yang lengkap untuk dibuatkan surat penawaran" },
        { status: 409 },
      );
    }

    await ensureQuotationIndexes(db);
    const data: { key: QuotationCompany["key"]; number: string; issuedAt: string }[] = [];
    // Berurutan supaya nomor mengikuti urutan penyedia.
    for (const { company } of groups) {
      const record = await getOrIssueQuotation(db, rid, company.key, auth.session.userId, (seq, date) =>
        formatLetterNumber(seq, company.code, date),
      );
      data.push({ key: company.key, number: record.number, issuedAt: record.issuedAt.toISOString() });
    }

    return NextResponse.json({ data });
  } catch (e) {
    console.error("Gagal menerbitkan surat penawaran", e);
    return NextResponse.json({ error: "Gagal menerbitkan nomor surat" }, { status: 500 });
  }
}
