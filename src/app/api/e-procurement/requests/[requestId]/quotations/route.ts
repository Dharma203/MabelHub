import { NextResponse } from "next/server";
import { rolesFor } from "@/lib/permissions";
import { notifyRequestParties } from "@/lib/qms-notifications";
import type { Db } from "mongodb";

import { assertRole } from "@/lib/auth-server";
import { photoView } from "@/lib/eproc-photos";
import { canViewRequest } from "@/lib/eproc-access";
import clientPromise, { getDbName } from "@/lib/mongodb";
import { quotationItemsOf } from "@/lib/sales-proposal";
import { withProductNames } from "@/lib/product-names";
import { formatLetterNumber, groupQuotationItems, isIssuable, type QuotationCompany } from "@/lib/quotation";
import { ensureQuotationIndexes, getOrIssueQuotation, QUOTATION_COLLECTION, type QuotationDoc } from "@/lib/quotation-store";

const DOWNLOAD_ROLES = rolesFor("sph.quotation");
const ISSUE_ROLES = rolesFor("sph.issue");
const released = (doc: Record<string, unknown>) => doc.statusAkhir === "RILIS SPH" || doc.statusAkhir === "PARTIAL SPH";

/** Bahan surat penawaran untuk tombol Download PDF: field yang dipakai di surat dan nomor yang sudah terbit. */
export async function GET(req: Request, { params }: { params: Promise<{ requestId: string }> }) {
  const auth = assertRole(req, DOWNLOAD_ROLES);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });

  try {
    const rid = decodeURIComponent((await params).requestId);
    const db: Db = (await clientPromise).db(getDbName());
    const doc = await db.collection("eproc_requests").findOne({ requestId: rid });
    if (!doc) return NextResponse.json({ error: "Request tidak ditemukan" }, { status: 404 });
    if (!(await canViewRequest(db, auth.session, doc))) {
      return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
    }
    if (!released(doc)) return NextResponse.json({ error: "SPH belum dirilis" }, { status: 409 });

    const issued = await db.collection<QuotationDoc>(QUOTATION_COLLECTION).find({ requestId: rid }).toArray();
    const { requestId, requestor, createdBy, assignedTo, pemohon, lokasi, termsSph } = doc;
    return NextResponse.json({
      data: {
        requestId,
        requestor,
        createdBy,
        assignedTo,
        pemohon,
        lokasi,
        termsSph,
        items: await withProductNames(db, quotationItemsOf(doc)),
        quotations: issued.map((q) => ({ key: q.perusahaan, number: q.number, issuedAt: q.issuedAt.toISOString() })),
        ...photoView(doc as unknown as Parameters<typeof photoView>[0]),
      },
    });
  } catch (e) {
    console.error("Gagal memuat bahan surat penawaran", e);
    return NextResponse.json({ error: "Gagal memuat surat penawaran" }, { status: 500 });
  }
}

/**
 * Menerbitkan nomor surat untuk tiap penyedia yang layak. Idempoten: nomor yang
 * sudah ada dikembalikan apa adanya.
 */
export async function POST(
  req: Request,
  { params }: { params: Promise<{ requestId: string }> },
) {
  // Leader menerbitkan surat dari halaman approval; hanya untuk request miliknya dan timnya.
  const auth = assertRole(req, ISSUE_ROLES);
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
    if (!(await canViewRequest(db, auth.session, doc))) {
      return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
    }
    const groups = groupQuotationItems(quotationItemsOf(doc)).filter(isIssuable);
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

    await notifyRequestParties(db, doc, auth.session.userId, {
      title: "Surat Penawaran Terbit",
      message: `${rid} · ${data.map((d) => d.number).join(", ")}`,
      link: `/qms/sales/eproc/${encodeURIComponent(rid)}`,
      requestId: rid,
    });
    return NextResponse.json({ data });
  } catch (e) {
    console.error("Gagal menerbitkan surat penawaran", e);
    return NextResponse.json({ error: "Gagal menerbitkan nomor surat" }, { status: 500 });
  }
}
