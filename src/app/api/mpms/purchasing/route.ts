import { NextResponse } from "next/server";
import { ObjectId, type Db } from "mongodb";

import { assertRole } from "@/lib/auth-server";
import clientPromise, { getDbName } from "@/lib/mongodb";
import { PROCUREMENT_COLLECTION, normalizeProcurement, type Procurement } from "@/lib/procurement";
import {
  LETTER_COLLECTION,
  PURCHASING_ROLES,
  buildPo,
  buildRfqs,
  cancelBlocker,
  companyKeyFor,
  formatLetterNumber,
  todayWib,
  type ApprovedPr,
  type PurchaseLetter,
} from "@/lib/purchase-letter";
import { QUOTATION_COLLECTION } from "@/lib/quotation-store";
import { SUPPLIER_COLLECTION, isDuplicateKeyError } from "@/lib/supplier";

const fail = (error: string, status: number) => NextResponse.json({ error }, { status });

async function getDb() {
  return (await clientPromise).db(getDbName());
}

/** Indeks unik menjaga dua pengguna tidak membuat RFQ/PO ganda secara bersamaan. */
async function ensureIndexes(db: Db) {
  const col = db.collection(LETTER_COLLECTION);
  await col.createIndex({ number: 1 }, { unique: true });
  // Indeks lama hanya mengizinkan satu RFQ per vendor; sekarang satu per vendor per bendera.
  await col.dropIndex("rfq_vendor_active").catch(() => {});
  await col.createIndex(
    { prNumber: 1, "vendor.name": 1, company: 1 },
    { name: "rfq_vendor_company_active", unique: true, partialFilterExpression: { type: "RFQ", status: "AKTIF" } },
  );
  await col.createIndex(
    { prNumber: 1, "items.itemId": 1 },
    { name: "po_item_active", unique: true, partialFilterExpression: { type: "PO", status: "AKTIF" } },
  );
}

/** PR disetujui saja, tanpa harga jual dan margin proyek. */
async function approvedPrs(db: Db): Promise<ApprovedPr[]> {
  const docs = await db.collection<Procurement>(PROCUREMENT_COLLECTION).find({}).sort({ updatedAt: -1 }).toArray();
  const found = docs.flatMap((raw) => {
    const doc = normalizeProcurement(raw);
    if (doc.status === "BATAL") return [];
    return doc.prs.filter((pr) => pr.status === "DISETUJUI").map((pr) => ({ doc, pr, id: String(raw._id) }));
  });
  const quotations = await db
    .collection<{ number: string; perusahaan: string }>(QUOTATION_COLLECTION)
    .find({ number: { $in: found.flatMap((f) => f.doc.sphNumbers) } })
    .toArray();
  const companyBySph = new Map(quotations.map((q) => [q.number, q.perusahaan]));

  // Barang lama belum menyimpan bendera: ikut SPH asalnya.
  const benderaOf = (doc: Procurement, itemId: string) => {
    const item = doc.items.find((d) => d.itemId === itemId);
    return item?.bendera || companyKeyFor(companyBySph.get(item?.sphNumber ?? doc.sphNumbers[0] ?? "") ?? "");
  };

  return found.map(({ doc, pr, id }) => ({
    prNumber: pr.prNumber,
    procurementId: id,
    code: doc.code,
    instansi: doc.instansi,
    company: companyKeyFor(companyBySph.get(doc.sphNumbers[0] ?? "") ?? ""),
    tanggalKebutuhan: pr.tanggalKebutuhan ?? "",
    lokasiKirim: pr.lokasiKirim ?? "",
    items: pr.items.map((i) => ({
      itemId: i.itemId,
      nama: i.nama,
      spesifikasi: doc.items.find((d) => d.itemId === i.itemId)?.spesifikasi ?? "",
      qty: i.qty,
      satuan: i.satuan,
      estimasiHpp: i.estimasiHpp,
      company: benderaOf(doc, i.itemId),
    })),
  }));
}

const findLetters = (db: Db, filter: Record<string, unknown>) =>
  db.collection<PurchaseLetter>(LETTER_COLLECTION).find(filter).sort({ createdAt: -1 }).toArray();

export async function GET(req: Request) {
  const gate = assertRole(req, PURCHASING_ROLES);
  if (!gate.ok) return fail(gate.error, gate.status);

  try {
    const db = await getDb();
    const vendors = await db
      .collection(SUPPLIER_COLLECTION)
      .find({ deleted_at: null }, { projection: { _id: 0, name: 1, pic_name: 1, no_telepon: 1, alamat: 1 } })
      .sort({ name: 1 })
      .toArray();
    return NextResponse.json({
      prs: await approvedPrs(db),
      letters: (await findLetters(db, {})).map((l) => ({ ...l, _id: String((l as { _id?: unknown })._id) })),
      vendors: vendors.map((v) => ({
        name: String(v.name ?? ""),
        pic: String(v.pic_name ?? ""),
        phone: String(v.no_telepon ?? ""),
        address: String(v.alamat ?? ""),
      })),
    });
  } catch (e) {
    console.error("Gagal memuat surat pembelian", e);
    return fail("Gagal memuat surat pembelian", 500);
  }
}

/** Body `{ type: "RFQ" | "PO", prNumber, ... }`. */
export async function POST(req: Request) {
  const gate = assertRole(req, PURCHASING_ROLES);
  if (!gate.ok) return fail(gate.error, gate.status);

  const body = await req.json().catch(() => null);
  if (!body || (body.type !== "RFQ" && body.type !== "PO")) return fail("Data tidak valid", 400);
  const type: "RFQ" | "PO" = body.type;

  try {
    const db = await getDb();
    await ensureIndexes(db);
    const pr = (await approvedPrs(db)).find((p) => p.prNumber === body.prNumber);
    if (!pr) return fail("PR tidak ditemukan atau belum disetujui", 404);

    const now = new Date();
    const letters = await findLetters(db, { prNumber: pr.prNumber });
    const result = (type === "RFQ" ? buildRfqs : buildPo)(pr, letters, body, todayWib(now));
    if (!result.ok) return fail(result.error, result.status);

    const by = gate.session.fullName || gate.session.username || "Unknown";
    const numbers: string[] = [];
    for (const draft of result.drafts) {
      const counter = await db
        .collection<{ _id: string; seq: number }>("counters")
        .findOneAndUpdate({ _id: type.toLowerCase() }, { $inc: { seq: 1 } }, { upsert: true, returnDocument: "after" });
      if (!counter) throw new Error("Counter surat tidak tersedia");
      const letter: PurchaseLetter = {
        ...draft,
        type,
        number: formatLetterNumber(type, counter.seq, draft.company, now),
        prNumber: pr.prNumber,
        procurementId: pr.procurementId,
        status: "AKTIF",
        signerName: by,
        createdAt: now,
        createdBy: by,
      };
      await db.collection<PurchaseLetter>(LETTER_COLLECTION).insertOne({ ...letter });
      numbers.push(letter.number);
    }
    return NextResponse.json({ data: { numbers } }, { status: 201 });
  } catch (e) {
    if (isDuplicateKeyError(e)) return fail("Surat serupa baru saja dibuat. Muat ulang halaman", 409);
    console.error("Gagal membuat surat pembelian", e);
    return fail("Gagal membuat surat", 500);
  }
}

/** Body `{ id }`: membatalkan surat; nomornya tidak dipakai ulang. */
export async function PATCH(req: Request) {
  const gate = assertRole(req, PURCHASING_ROLES);
  if (!gate.ok) return fail(gate.error, gate.status);

  const body = await req.json().catch(() => null);
  const id = typeof body?.id === "string" ? body.id : "";
  if (!ObjectId.isValid(id)) return fail("Surat tidak ditemukan", 404);

  try {
    const db = await getDb();
    const col = db.collection<PurchaseLetter>(LETTER_COLLECTION);
    const letter = await col.findOne({ _id: new ObjectId(id) });
    if (!letter) return fail("Surat tidak ditemukan", 404);
    const blocker = cancelBlocker(letter, await findLetters(db, { prNumber: letter.prNumber }));
    if (blocker) return fail(blocker, 409);
    await col.updateOne({ _id: new ObjectId(id) }, { $set: { status: "BATAL" } });
    return NextResponse.json({ data: { number: letter.number } });
  } catch (e) {
    console.error("Gagal membatalkan surat", e);
    return fail("Gagal membatalkan surat", 500);
  }
}
