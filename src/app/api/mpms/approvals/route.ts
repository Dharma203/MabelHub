import { NextResponse } from "next/server";
import { ObjectId, type Db } from "mongodb";

import { assertRole } from "@/lib/auth-server";
import { canViewRequest } from "@/lib/eproc-access";
import clientPromise, { getDbName } from "@/lib/mongodb";
import {
  PROCUREMENT_APPROVER_ROLES,
  PROCUREMENT_COLLECTION,
  applyDecision,
  approvalView,
  normalizeProcurement,
  sphItemInputs,
  type Procurement,
  type SphDoc,
  type SphSourceItems,
} from "@/lib/procurement";
import { QUOTATION_COLLECTION } from "@/lib/quotation-store";

type Session = { userId: string; role: string };

/** Leader hanya menjangkau proyek dari request miliknya dan timnya, sama seperti approval e-procurement. */
// Semua SPH dalam satu proyek milik sales yang sama, jadi cukup periksa SPH pertama.
async function canApprove(db: Db, session: Session, sphNumber: string | undefined) {
  if (session.role === "SUPERADMIN") return true;
  if (!sphNumber) return false;
  const quotation = await db.collection<SphDoc>(QUOTATION_COLLECTION).findOne({ number: sphNumber });
  if (!quotation) return false;
  const request = await db.collection("eproc_requests").findOne({ requestId: quotation.requestId });
  return !!request && canViewRequest(db, session, request);
}

type SphRequest = SphSourceItems & { requestId: string; klpd?: string; pemohon?: string };

/** Semua SPH terbit dalam jangkauan approver, beserta barang yang akan disetujui. */
async function sphQueue(db: Db, session: Session) {
  const quotations = await db.collection<SphDoc>(QUOTATION_COLLECTION).find({}).sort({ issuedAt: -1 }).toArray();
  const requests = await db
    .collection<SphRequest>("eproc_requests")
    .find({ requestId: { $in: quotations.map((q) => q.requestId) } })
    .toArray();
  const byId = new Map(requests.map((r) => [r.requestId, r]));
  const rows = [];
  for (const quotation of quotations) {
    const request = byId.get(quotation.requestId);
    if (!request || !(await canViewRequest(db, session, request))) continue;
    const items = sphItemInputs(quotation.perusahaan, request);
    rows.push({
      number: quotation.number,
      requestId: quotation.requestId,
      instansi: request.klpd || request.pemohon || "-",
      issuedAt: quotation.issuedAt,
      items: items.map((i) => ({ nama: i.nama, qty: i.qty, harga: i.hargaJual })),
      total: items.reduce((sum, i) => sum + i.qty * i.hargaJual, 0),
      disetujui: quotation.persetujuanLeader ?? null,
    });
  }
  return rows;
}

async function approveSph(db: Db, session: Session & { fullName?: string; username?: string }, number: string) {
  const col = db.collection<SphDoc>(QUOTATION_COLLECTION);
  const quotation = await col.findOne({ number });
  if (!quotation) return NextResponse.json({ error: "SPH tidak ditemukan" }, { status: 404 });
  const request = await db.collection("eproc_requests").findOne({ requestId: quotation.requestId });
  if (!request || !(await canViewRequest(db, session, request))) {
    return NextResponse.json({ error: "SPH ini di luar akses Anda" }, { status: 403 });
  }
  if (quotation.persetujuanLeader) return NextResponse.json({ error: "SPH sudah disetujui" }, { status: 409 });
  const persetujuanLeader = {
    by: session.fullName || session.username || "Unknown",
    byId: session.userId,
    at: new Date(),
  };
  await col.updateOne({ number }, { $set: { persetujuanLeader } });
  return NextResponse.json({ data: { ok: true } });
}

export async function GET(req: Request) {
  const gate = assertRole(req, PROCUREMENT_APPROVER_ROLES);
  if (!gate.ok) return NextResponse.json({ error: gate.error }, { status: gate.status });

  try {
    const db = (await clientPromise).db(getDbName());
    const docs = await db
      .collection<Procurement & { _id?: unknown }>(PROCUREMENT_COLLECTION)
      .find({})
      .sort({ updatedAt: -1, code: 1 })
      .toArray();
    const views = [];
    for (const doc of docs) {
      const view = approvalView(String(doc._id), normalizeProcurement(doc));
      if (view.khusus.length + view.pr.length === 0) continue;
      if (await canApprove(db, gate.session, normalizeProcurement(doc).sphNumbers[0])) views.push(view);
    }
    return NextResponse.json({
      sph: await sphQueue(db, gate.session),
      khusus: views.flatMap((v) => v.khusus),
      pr: views.flatMap((v) => v.pr),
    });
  } catch (e) {
    console.error("Gagal memuat persetujuan procurement", e);
    return NextResponse.json({ error: "Gagal memuat data persetujuan" }, { status: 500 });
  }
}

/** Body `{ type: "sph", ref }` atau `{ procurementId, type, ref, decision, note }`. */
export async function POST(req: Request) {
  const gate = assertRole(req, PROCUREMENT_APPROVER_ROLES);
  if (!gate.ok) return NextResponse.json({ error: gate.error }, { status: gate.status });

  try {
    const body = await req.json().catch(() => null);
    if (body?.type === "sph") {
      const db = (await clientPromise).db(getDbName());
      return approveSph(db, gate.session, String(body.ref ?? ""));
    }
    const id = String(body?.procurementId ?? "");
    if (!body || !ObjectId.isValid(id)) return NextResponse.json({ error: "Data tidak valid" }, { status: 400 });

    const db = (await clientPromise).db(getDbName());
    const col = db.collection<Procurement>(PROCUREMENT_COLLECTION);
    const found = await col.findOne({ _id: new ObjectId(id) });
    if (!found) return NextResponse.json({ error: "Pengadaan tidak ditemukan" }, { status: 404 });
    if (!(await canApprove(db, gate.session, normalizeProcurement(found).sphNumbers[0]))) {
      return NextResponse.json({ error: "Proyek ini di luar akses Anda" }, { status: 403 });
    }

    const current = normalizeProcurement(found);
    const result = applyDecision(current, body, {
      by: gate.session.fullName || gate.session.username || "Unknown",
      now: new Date(),
      newId: () => "",
    });
    if (!result.ok) return NextResponse.json({ error: result.error }, { status: result.status });

    const next: Procurement & { _id?: unknown } = { ...result.doc, version: current.version + 1 };
    delete next._id;
    const { matchedCount } = await col.updateOne(
      { _id: new ObjectId(id), version: current.version },
      { $set: next },
    );
    if (matchedCount === 0) {
      return NextResponse.json({ error: "Data sudah diubah pengguna lain. Muat ulang lalu coba lagi" }, { status: 409 });
    }
    return NextResponse.json({ data: { ok: true } });
  } catch (e) {
    console.error("Gagal menyimpan keputusan procurement", e);
    return NextResponse.json({ error: "Gagal menyimpan keputusan" }, { status: 500 });
  }
}
