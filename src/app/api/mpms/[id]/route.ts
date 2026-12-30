import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { ObjectId, type Db } from "mongodb";

import { assertRole } from "@/lib/auth-server";
import clientPromise, { getDbName } from "@/lib/mongodb";
import {
  PROCUREMENT_COLLECTION,
  PROCUREMENT_ROLES,
  applyAction,
  computeCosting,
  formatPrNumber,
  isSphReleased,
  normalizeProcurement,
  parseMinMargin,
  parsePrInput,
  prBlocker,
  sphItemInputs,
  type ItemInput,
  type Procurement,
  type SphDoc,
  type SphSourceItems,
} from "@/lib/procurement";
import { QUOTATION_COLLECTION } from "@/lib/quotation-store";

type Context = { params: Promise<{ id: string }> };

const notFound = () => NextResponse.json({ error: "Pengadaan tidak ditemukan" }, { status: 404 });

const present = (id: string, doc: Procurement) => ({
  data: { ...doc, _id: id, costing: computeCosting(doc) },
  config: { minMarginPct: parseMinMargin(process.env.MPMS_MIN_MARGIN_PCT) },
});

async function findQuotation(db: Db, sphNumber: string | null) {
  if (!sphNumber) return null;
  return db.collection<SphDoc>(QUOTATION_COLLECTION).findOne({ number: sphNumber });
}

/** Ringkasan request dan SPH asal, supaya proyek bisa ditelusuri tanpa membuka modul e-procurement. */
async function findSource(db: Db, sphNumber: string | null) {
  const quotation = await findQuotation(db, sphNumber);
  if (!quotation) return null;
  const request = await db.collection("eproc_requests").findOne({ requestId: quotation.requestId });
  const field = (name: string) => String(request?.[name] ?? "");
  return {
    requestId: quotation.requestId,
    requestor: field("requestor"),
    pemohon: field("pemohon"),
    lokasi: field("lokasi"),
    tanggalSubmit: field("tanggalSubmit"),
    deadlineUsulan: field("deadlineUsulan"),
    sphIssuedAt: quotation.issuedAt,
    released: isSphReleased(quotation),
  };
}

export async function GET(req: Request, { params }: Context) {
  const gate = assertRole(req, PROCUREMENT_ROLES);
  if (!gate.ok) return NextResponse.json({ error: gate.error }, { status: gate.status });

  try {
    const { id } = await params;
    if (!ObjectId.isValid(id)) return notFound();
    const client = await clientPromise;
    const db = client.db(getDbName());
    const doc = await db.collection<Procurement>(PROCUREMENT_COLLECTION).findOne({ _id: new ObjectId(id) });
    if (!doc) return notFound();
    return NextResponse.json({
      ...present(id, normalizeProcurement(doc)),
      source: await findSource(db, doc.sphNumber),
    });
  } catch (e) {
    console.error("Gagal memuat pengadaan", e);
    return NextResponse.json({ error: "Gagal memuat pengadaan" }, { status: 500 });
  }
}

export async function PATCH(req: Request, { params }: Context) {
  const gate = assertRole(req, PROCUREMENT_ROLES);
  if (!gate.ok) return NextResponse.json({ error: gate.error }, { status: gate.status });

  try {
    const { id } = await params;
    if (!ObjectId.isValid(id)) return notFound();
    const body = await req.json().catch(() => null);
    if (!body || typeof body !== "object") {
      return NextResponse.json({ error: "Data tidak valid" }, { status: 400 });
    }

    const client = await clientPromise;
    const db = client.db(getDbName());
    const col = db.collection<Procurement>(PROCUREMENT_COLLECTION);
    const found = await col.findOne({ _id: new ObjectId(id) });
    if (!found) return notFound();
    const current = normalizeProcurement(found);

    let sphReleased = false;
    let prNumber: string | undefined;
    let sphItems: ItemInput[] | undefined;
    const now = new Date();
    if (body.action === "syncItems") {
      const quotation = await findQuotation(db, current.sphNumber);
      if (quotation) {
        const source = await db
          .collection<SphSourceItems & { requestId: string }>("eproc_requests")
          .findOne({ requestId: quotation.requestId });
        sphItems = sphItemInputs(quotation.perusahaan, source);
      }
    }
    if (body.action === "createPr") {
      sphReleased = isSphReleased(await findQuotation(db, current.sphNumber));
      // Nomor PR baru diambil bila syaratnya terpenuhi, supaya urutan tidak bolong.
      if (!prBlocker(current, sphReleased) && parsePrInput(body)) {
        const counter = await db
          .collection<{ _id: string; seq: number }>("counters")
          .findOneAndUpdate(
            { _id: "purchase_requisition" },
            { $inc: { seq: 1 } },
            { upsert: true, returnDocument: "after" },
          );
        if (!counter) throw new Error("Counter PR tidak tersedia");
        prNumber = formatPrNumber(counter.seq, now);
      }
    }

    const result = applyAction(current, body, {
      by: gate.session.fullName || gate.session.username || "Unknown",
      now,
      newId: randomUUID,
      sphReleased,
      prNumber,
      sphItems,
    });
    if (!result.ok) return NextResponse.json({ error: result.error }, { status: result.status });

    const next: Procurement & { _id?: unknown } = { ...result.doc, version: current.version + 1 };
    delete next._id;
    // Ditulis lewat QMS; jangan ditimpa salinan lama yang dibaca di atas.
    delete next.projectDocumentations;
    const { matchedCount } = await col.updateOne(
      { _id: new ObjectId(id), version: current.version },
      { $set: next },
    );
    if (matchedCount === 0) {
      return NextResponse.json(
        { error: "Data sudah diubah pengguna lain. Muat ulang lalu coba lagi" },
        { status: 409 },
      );
    }
    return NextResponse.json(present(id, next));
  } catch (e) {
    console.error("Gagal menyimpan pengadaan", e);
    return NextResponse.json({ error: "Gagal menyimpan perubahan" }, { status: 500 });
  }
}
