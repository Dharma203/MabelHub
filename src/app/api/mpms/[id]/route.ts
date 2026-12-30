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
  withSphDetails,
  type ItemInput,
  type Procurement,
} from "@/lib/procurement";
import { allReleased, itemsOfSph, loadSph, projectsUsing, sphGroupKey, type LoadedSph } from "@/lib/procurement-sph";
import { LETTER_COLLECTION, type PurchaseLetter } from "@/lib/purchase-letter";
import { QUOTATION_COLLECTION } from "@/lib/quotation-store";

type Context = { params: Promise<{ id: string }> };

const notFound = () => NextResponse.json({ error: "Pengadaan tidak ditemukan" }, { status: 404 });

const present = (id: string, doc: Procurement) => ({
  data: { ...doc, _id: id, costing: computeCosting(doc) },
  config: { minMarginPct: parseMinMargin(process.env.MPMS_MIN_MARGIN_PCT) },
});

/** Ringkasan request dan SPH asal, supaya proyek bisa ditelusuri tanpa membuka modul e-procurement. */
const toSource = ({ quotation, source }: LoadedSph) => ({
  number: quotation.number,
  requestId: quotation.requestId,
  requestor: source?.requestor ?? "",
  pemohon: source?.pemohon ?? "",
  lokasi: source?.lokasi ?? "",
  tanggalSubmit: String(source?.tanggalSubmit ?? ""),
  deadlineUsulan: String(source?.deadlineUsulan ?? ""),
  sphIssuedAt: quotation.issuedAt,
  released: isSphReleased(quotation),
});

/** SPH Released yang belum diproses dan satu kelompok dengan SPH proyek. */
async function addableSph(db: Db, loaded: LoadedSph[]): Promise<string[]> {
  if (!loaded.length) return [];
  const group = sphGroupKey(loaded[0].source);
  const quotations = await db.collection(QUOTATION_COLLECTION).find({}).toArray();
  const all = await loadSph(db, quotations.map((q) => String(q.number)));
  const candidates = all.filter((s) => isSphReleased(s.quotation) && s.source && sphGroupKey(s.source) === group);
  const used = await db
    .collection<Procurement & { sphNumber?: string }>(PROCUREMENT_COLLECTION)
    .find(projectsUsing(candidates.map((s) => s.quotation.number)))
    .toArray();
  const taken = new Set(used.flatMap((d) => normalizeProcurement(d).sphNumbers));
  return candidates.map((s) => s.quotation.number).filter((n) => !taken.has(n));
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
    const current = normalizeProcurement(doc);
    const loaded = await loadSph(db, current.sphNumbers);
    return NextResponse.json({
      ...present(id, withSphDetails(current, itemsOfSph(loaded))),
      sources: loaded.map(toSource),
      released: allReleased(current.sphNumbers, loaded),
      addable: await addableSph(db, loaded),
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
    const normalized = normalizeProcurement(found);
    const current = withSphDetails(normalized, itemsOfSph(await loadSph(db, normalized.sphNumbers)));

    let orderedItemIds: string[] | undefined;
    if (body.action === "setBendera") {
      const orders = await db
        .collection<PurchaseLetter>(LETTER_COLLECTION)
        .find({ procurementId: id, type: "PO", status: "AKTIF" })
        .toArray();
      orderedItemIds = orders.flatMap((o) => o.items.map((i) => i.itemId));
    }

    let sphReleased = false;
    let prNumber: string | undefined;
    let sphItems: ItemInput[] | undefined;
    const now = new Date();
    let addSph: { number: string; items: ItemInput[] } | undefined;
    if (body.action === "syncItems") {
      sphItems = itemsOfSph(await loadSph(db, current.sphNumbers));
    }
    if (body.action === "addSph") {
      const number = String(body.sphNumber ?? "");
      const loaded = await loadSph(db, current.sphNumbers);
      if ((await addableSph(db, loaded)).includes(number)) addSph = { number, items: itemsOfSph(await loadSph(db, [number])) };
    }
    if (body.action === "createPr") {
      sphReleased = allReleased(current.sphNumbers, await loadSph(db, current.sphNumbers));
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
      addSph,
      orderedItemIds,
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
