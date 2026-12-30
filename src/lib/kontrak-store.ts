import type { Db, Filter } from "mongodb";

import { sphNumbersOf, sphOwner, type KontrakRow } from "@/lib/kontrak";
import { PROCUREMENT_COLLECTION, normalizeProcurement, type Procurement } from "@/lib/procurement";
import { QUOTATION_COMPANIES } from "@/lib/quotation";
import { QUOTATION_COLLECTION, type QuotationDoc } from "@/lib/quotation-store";
import { ledBy } from "@/lib/team-leader";

type Session = { userId: string; role: string };

/** Sales: dirinya. Leader Sales: dirinya dan anggota timnya. */
async function ownerIds(db: Db, session: Session): Promise<string[]> {
  if (session.role !== "LEADER_SALES") return [session.userId];
  const team = await db.collection("teams").findOne(ledBy(session.userId));
  return [session.userId, ...((team?.memberIds as string[] | undefined) ?? [])];
}

/**
 * Kontrak yang boleh dilihat sesi ini. Field `sales` dipakai bila ada; dokumen lama
 * ditelusuri dari SPH ke request asalnya.
 */
export async function listKontrak(db: Db, session: Session, filter: Filter<Procurement> = {}): Promise<KontrakRow[]> {
  // shortcut: pemilik disaring di memori, pindahkan ke query bila kontrak sudah ribuan.
  const docs = await db.collection<Procurement>(PROCUREMENT_COLLECTION).find(filter).sort({ updatedAt: -1 }).toArray();
  const quotations = await db
    .collection<QuotationDoc>(QUOTATION_COLLECTION)
    .find({ number: { $in: docs.flatMap(sphNumbersOf) } })
    .toArray();
  const requests = await db
    .collection("eproc_requests")
    .find(
      { requestId: { $in: quotations.map((q) => q.requestId) } },
      { projection: { _id: 0, requestId: 1, requestor: 1, createdBy: 1, assignedTo: 1, usulanSales: 1 } },
    )
    .toArray();
  const quotationOf = new Map(quotations.map((q) => [q.number, q]));
  const requestOf = new Map(requests.map((r) => [String(r.requestId), r]));
  const ids = await ownerIds(db, session);

  const owners = (doc: Procurement) => {
    if (doc.sales?.userId) return [{ userId: doc.sales.userId, name: doc.sales.name }];
    return sphNumbersOf(doc).map((number) => {
      const q = quotationOf.get(number);
      const request = q && requestOf.get(q.requestId);
      return q && request ? sphOwner(q.perusahaan, request as Parameters<typeof sphOwner>[1]) : { userId: "", name: "" };
    });
  };

  return docs
    .filter((doc) => owners(doc).some((o) => !!o.userId && ids.includes(o.userId)))
    .map((doc) => ({
      _id: String((doc as { _id?: unknown })._id),
      code: doc.code,
      judul: doc.judul,
      requestor: [...new Set(owners(doc).map((o) => o.name).filter(Boolean))].join(", "),
      instansi: doc.instansi,
      status: doc.status,
      kontraks: normalizeProcurement(doc).kontraks.map(({ nomor, tanggal }) => ({ nomor, tanggal })),
      sph: sphNumbersOf(doc).map((number) => {
        const q = quotationOf.get(number);
        const key = q?.perusahaan.replace(/^sales:/, "");
        return {
          number,
          company: q?.perusahaan ?? "",
          penerbit: QUOTATION_COMPANIES.find((c) => c.key === key)?.name ?? key ?? "-",
          requestId: q?.requestId ?? "-",
          issuedAt: q?.issuedAt ? new Date(q.issuedAt).toISOString() : null,
        };
      }),
      documents: (doc.projectDocumentations ?? []).map((d) => ({
        docId: d.docId,
        name: d.name,
        url: d.url,
        contentType: d.contentType,
        uploadedAt: new Date(d.uploadedAt).toISOString(),
        uploadedBy: d.uploadedBy.name,
      })),
    }));
}
