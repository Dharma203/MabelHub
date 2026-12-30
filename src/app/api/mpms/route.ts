import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { ObjectId, type Db } from "mongodb";

import { assertRole } from "@/lib/auth-server";
import { sphOwner } from "@/lib/kontrak";
import clientPromise, { getDbName } from "@/lib/mongodb";
import {
  ACTIVITY_LIMIT,
  PROCUREMENT_COLLECTION,
  PROCUREMENT_ROLES,
  computeCosting,
  formatProjectCode,
  MAX_ITEMS,
  isSphReleased,
  newItem,
  normalizeProcurement,
  parseMinMargin,
  type Procurement,
  type SphDoc,
} from "@/lib/procurement";
import {
  allReleased,
  instansiOf,
  itemsOfSph,
  loadSph,
  projectsUsing,
  sphGroupKey,
  type SphRequest,
} from "@/lib/procurement-sph";
import { companyKeyFor } from "@/lib/purchase-letter";
import { QUOTATION_COLLECTION } from "@/lib/quotation-store";
import { isDuplicateKeyError } from "@/lib/supplier";

async function ensureIndexes(db: Db) {
  const col = db.collection(PROCUREMENT_COLLECTION);
  await col.createIndex({ code: 1 }, { unique: true });
  // Satu SPH hanya boleh punya satu pengadaan.
  await col.createIndex(
    { sphNumbers: 1 },
    { unique: true, partialFilterExpression: { sphNumbers: { $type: "string" } } },
  );
}

/** Seluruh data ruang kerja: proyek, semua SPH Released, dan aktivitas terbaru. */
export async function GET(req: Request) {
  const gate = assertRole(req, PROCUREMENT_ROLES);
  if (!gate.ok) return NextResponse.json({ error: gate.error }, { status: gate.status });

  try {
    const client = await clientPromise;
    const db = client.db(getDbName());
    const docs = (
      await db.collection<Procurement & { _id?: unknown }>(PROCUREMENT_COLLECTION).find({}).sort({ updatedAt: -1, code: 1 }).toArray()
    ).map((d) => ({ ...normalizeProcurement(d), _id: d._id }));

    const quotations = await db.collection<SphDoc>(QUOTATION_COLLECTION).find({}).sort({ issuedAt: -1 }).toArray();
    const sources = await db
      .collection<SphRequest>("eproc_requests")
      .find(
        { requestId: { $in: quotations.map((s) => s.requestId) } },
        { projection: { _id: 0, requestId: 1, klpd: 1, pemohon: 1, assignedTo: 1, createdBy: 1, requestor: 1, "usulanSales.sales": 1 } },
      )
      .toArray();
    const sourceById = new Map(sources.map((s) => [s.requestId, s]));
    const procurementBySph = new Map(docs.flatMap((d) => d.sphNumbers.map((n) => [n, String(d._id)] as const)));

    const sph = quotations.map((s) => {
      const source = sourceById.get(s.requestId);
      return {
        number: s.number,
        issuedAt: s.issuedAt,
        released: isSphReleased(s),
        instansi: instansiOf(source) || "-",
        group: sphGroupKey(s.perusahaan, source),
        company: companyKeyFor(s.perusahaan),
        sales: sphOwner(s.perusahaan, (source ?? {}) as Parameters<typeof sphOwner>[1]),
        procurementId: procurementBySph.get(s.number) ?? null,
      };
    });

    const history = docs
      // Dibalik dulu agar entri dengan waktu sama tetap tampil yang terbaru di atas.
      .flatMap((d) => [...d.history].reverse().map((h) => ({ ...h, procurementId: String(d._id), code: d.code })))
      .sort((a, b) => b.at.getTime() - a.at.getTime())
      .slice(0, ACTIVITY_LIMIT);

    const data = docs.map((d) => ({ ...d, history: undefined, _id: String(d._id), costing: computeCosting(d) }));

    // Sales aktif tanpa kontrak tetap tampil di statistik.
    const marketing = (
      await db.collection("users").find({ role: "SALES", isActive: { $ne: false } }, { projection: { fullName: 1 } }).toArray()
    ).map((u) => ({ userId: String(u._id), name: String(u.fullName ?? "") }));

    return NextResponse.json({
      data,
      sph,
      marketing,
      history,
      config: { minMarginPct: parseMinMargin(process.env.MPMS_MIN_MARGIN_PCT) },
    });
  } catch (e) {
    console.error("Gagal memuat dashboard procurement", e);
    return NextResponse.json({ error: "Gagal memuat data pengadaan" }, { status: 500 });
  }
}

/** Body `{ sphNumbers, nama }`: proyek procurement hanya berasal dari SPH Released. */
export async function POST(req: Request) {
  const gate = assertRole(req, PROCUREMENT_ROLES);
  if (!gate.ok) return NextResponse.json({ error: gate.error }, { status: gate.status });

  const body = await req.json().catch(() => ({}));
  const sphNumbers: string[] = Array.isArray(body?.sphNumbers)
    ? [...new Set<string>(body.sphNumbers.filter((n: unknown): n is string => typeof n === "string").map((n: string) => n.trim()).filter(Boolean))]
    : [];
  if (!sphNumbers.length) return NextResponse.json({ error: "Nomor SPH wajib diisi" }, { status: 400 });
  const nama = typeof body?.nama === "string" ? body.nama.trim().slice(0, 200) : "";
  if (!nama) return NextResponse.json({ error: "Nama proyek wajib diisi" }, { status: 400 });

  try {
    const client = await clientPromise;
    const db = client.db(getDbName());
    const col = db.collection<Procurement>(PROCUREMENT_COLLECTION);
    await ensureIndexes(db);

    if (await col.findOne(projectsUsing(sphNumbers))) {
      return NextResponse.json({ error: "SPH ini sudah diproses" }, { status: 409 });
    }
    const loaded = await loadSph(db, sphNumbers);
    if (loaded.length !== sphNumbers.length || loaded.some((s) => !s.source)) {
      return NextResponse.json({ error: "SPH tidak ditemukan" }, { status: 404 });
    }
    if (!allReleased(sphNumbers, loaded)) {
      return NextResponse.json({ error: "SPH belum disetujui Leader" }, { status: 409 });
    }
    if (new Set(loaded.map((s) => sphGroupKey(s.quotation.perusahaan, s.source))).size > 1) {
      return NextResponse.json({ error: "Gabungan SPH harus dari perusahaan, instansi, dan sales yang sama" }, { status: 409 });
    }
    const inputs = itemsOfSph(loaded);
    if (inputs.length > MAX_ITEMS) {
      return NextResponse.json({ error: `Maksimal ${MAX_ITEMS} barang per proyek` }, { status: 409 });
    }
    const source = loaded[0].source!;
    const instansi = instansiOf(source);
    const counter = await db
      .collection<{ _id: string; seq: number }>("counters")
      .findOneAndUpdate({ _id: "mpms_project" }, { $inc: { seq: 1 } }, { upsert: true, returnDocument: "after" });
    if (!counter) throw new Error("Counter pengadaan tidak tersedia");

    const userId = source.assignedTo?.userId ?? "";
    const salesName = source.assignedTo?.fullName ?? "";
    const user = ObjectId.isValid(userId)
      ? await db.collection("users").findOne({ _id: new ObjectId(userId) }, { projection: { salesCode: 1 } })
      : null;

    const now = new Date();
    const doc: Procurement = {
      code: formatProjectCode({ seq: counter.seq, instansi, date: now, sales: { fullName: salesName, salesCode: user?.salesCode } }),
      judul: nama,
      sales: { userId, name: salesName },
      instansi,
      sphNumbers,
      status: "BELUM",
      biayaLain: 0,
      items: inputs.map((input) => newItem(randomUUID(), input)),
      requests: [],
      history: [],
      kontrak: null,
      prs: [],
      dokumen: [],
      version: 1,
      createdAt: now,
      updatedAt: now,
      updated_by: gate.session.fullName || gate.session.username || "Unknown",
    };
    const { insertedId } = await col.insertOne({ ...doc });
    return NextResponse.json({ data: { _id: String(insertedId), code: doc.code } }, { status: 201 });
  } catch (e) {
    if (isDuplicateKeyError(e)) {
      return NextResponse.json({ error: "SPH ini sudah diproses" }, { status: 409 });
    }
    console.error("Gagal memproses SPH", e);
    return NextResponse.json({ error: "Gagal memproses SPH" }, { status: 500 });
  }
}
