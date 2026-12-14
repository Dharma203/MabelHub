import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import type { Db } from "mongodb";

import { assertRole } from "@/lib/auth-server";
import { escapeRegex } from "@/lib/contract-query";
import clientPromise, { getDbName } from "@/lib/mongodb";
import {
  MAX_ITEMS,
  NEGOTIATION_STATUSES,
  PROCUREMENT_COLLECTION,
  PROCUREMENT_PAGE_SIZE,
  PROCUREMENT_ROLES,
  computeCosting,
  formatProcurementCode,
  newItem,
  parseItemInput,
  type ItemInput,
  type Procurement,
} from "@/lib/procurement";
import { groupQuotationItems, type QuotationItem } from "@/lib/quotation";
import { QUOTATION_COLLECTION, type QuotationDoc } from "@/lib/quotation-store";
import { isDuplicateKeyError } from "@/lib/supplier";

type SphSource = { requestId: string; klpd?: string; pemohon?: string; items?: QuotationItem[] };

const FEED_LIMIT = 20;

async function ensureIndexes(db: Db) {
  const col = db.collection(PROCUREMENT_COLLECTION);
  await col.createIndex({ code: 1 }, { unique: true });
  // Satu SPH hanya boleh punya satu pengadaan.
  await col.createIndex(
    { sphNumber: 1 },
    { unique: true, partialFilterExpression: { sphNumber: { $type: "string" } } },
  );
}

export async function GET(req: Request) {
  const gate = assertRole(req, PROCUREMENT_ROLES);
  if (!gate.ok) return NextResponse.json({ error: gate.error }, { status: gate.status });

  try {
    const params = new URL(req.url).searchParams;
    const q = (params.get("q") ?? "").trim().slice(0, 100);
    const status = NEGOTIATION_STATUSES.find((s) => s === params.get("status"));

    const client = await clientPromise;
    const db = client.db(getDbName());
    const col = db.collection<Procurement>(PROCUREMENT_COLLECTION);

    // Ringkasan dan antrean dihitung dari seluruh data, bukan halaman yang tampil.
    const all = await col.find({}).sort({ updatedAt: -1, code: 1 }).toArray();

    const rx = q ? new RegExp(escapeRegex(q), "i") : null;
    const matched = all.filter(
      (d) =>
        (!status || d.status === status) &&
        (!rx || [d.code, d.judul, d.instansi, d.sphNumber ?? ""].some((v) => rx.test(v))),
    );
    const totalPages = Math.max(1, Math.ceil(matched.length / PROCUREMENT_PAGE_SIZE));
    const page = Math.min(Math.max(1, Math.floor(Number(params.get("page"))) || 1), totalPages);

    const active = all.filter((d) => d.status !== "BATAL");
    const costings = active.map(computeCosting);
    const summary = {
      total: all.length,
      negosiasi: all.filter((d) => d.status === "NEGOSIASI").length,
      deal: all.filter((d) => d.status === "DEAL").length,
      pendingRequests: active.flatMap((d) => d.requests).filter((r) => r.status === "PENDING").length,
      totalJual: costings.reduce((sum, c) => sum + c.totalJual, 0),
      margin: costings.reduce((sum, c) => sum + c.margin, 0),
    };

    const requests = active
      .flatMap((d) =>
        d.requests
          .filter((r) => r.status === "PENDING")
          .map((r) => {
            const item = d.items.find((i) => i.itemId === r.itemId);
            return {
              ...r,
              procurementId: String(d._id),
              code: d.code,
              itemName: item?.nama ?? "-",
              hargaSekarang: item?.hargaJual ?? null,
            };
          }),
      )
      .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());

    const history = all
      .flatMap((d) => d.history.map((h) => ({ ...h, procurementId: String(d._id), code: d.code })))
      .sort((a, b) => b.at.getTime() - a.at.getTime())
      .slice(0, FEED_LIMIT);

    const quotations = await db
      .collection<QuotationDoc>(QUOTATION_COLLECTION)
      .find({})
      .sort({ issuedAt: -1 })
      .limit(FEED_LIMIT)
      .toArray();
    const sources = await db
      .collection<SphSource>("eproc_requests")
      .find(
        { requestId: { $in: quotations.map((s) => s.requestId) } },
        { projection: { _id: 0, requestId: 1, klpd: 1, pemohon: 1 } },
      )
      .toArray();
    const sph = quotations.map((s) => {
      const source = sources.find((r) => r.requestId === s.requestId);
      return {
        number: s.number,
        issuedAt: s.issuedAt,
        instansi: source?.klpd || source?.pemohon || "-",
        procurementId: String(all.find((d) => d.sphNumber === s.number)?._id ?? "") || null,
      };
    });

    const data = matched.slice((page - 1) * PROCUREMENT_PAGE_SIZE, page * PROCUREMENT_PAGE_SIZE).map((d) => ({
      _id: String(d._id),
      code: d.code,
      judul: d.judul,
      instansi: d.instansi,
      sphNumber: d.sphNumber,
      status: d.status,
      itemCount: d.items.length,
      updatedAt: d.updatedAt,
      costing: computeCosting(d),
    }));

    return NextResponse.json({
      data,
      pagination: { page, pageSize: PROCUREMENT_PAGE_SIZE, total: matched.length, totalPages },
      summary,
      requests: requests.slice(0, FEED_LIMIT),
      history,
      sph,
    });
  } catch (e) {
    console.error("Gagal memuat dashboard procurement", e);
    return NextResponse.json({ error: "Gagal memuat data pengadaan" }, { status: 500 });
  }
}

/** Body `{ sphNumber }` menyalin barang dari SPH; selain itu `{ judul, instansi }`. */
export async function POST(req: Request) {
  const gate = assertRole(req, PROCUREMENT_ROLES);
  if (!gate.ok) return NextResponse.json({ error: gate.error }, { status: gate.status });

  const body = await req.json().catch(() => ({}));
  const sphNumber = typeof body?.sphNumber === "string" ? body.sphNumber.trim() : "";
  let judul = typeof body?.judul === "string" ? body.judul.trim().slice(0, 200) : "";
  let instansi = typeof body?.instansi === "string" ? body.instansi.trim().slice(0, 200) : "";
  if (!sphNumber && !judul) {
    return NextResponse.json({ error: "Judul pengadaan wajib diisi" }, { status: 400 });
  }

  try {
    const client = await clientPromise;
    const db = client.db(getDbName());
    const col = db.collection<Procurement>(PROCUREMENT_COLLECTION);
    await ensureIndexes(db);

    let inputs: ItemInput[] = [];
    if (sphNumber) {
      if (await col.findOne({ sphNumber })) {
        return NextResponse.json({ error: "SPH ini sudah punya pengadaan" }, { status: 409 });
      }
      const quotation = await db.collection<QuotationDoc>(QUOTATION_COLLECTION).findOne({ number: sphNumber });
      const source = quotation
        ? await db.collection<SphSource>("eproc_requests").findOne({ requestId: quotation.requestId })
        : null;
      if (!quotation || !source) {
        return NextResponse.json({ error: "SPH tidak ditemukan" }, { status: 404 });
      }
      const group = groupQuotationItems(source.items ?? []).find((g) => g.key === quotation.perusahaan);
      inputs = (group?.lines ?? []).slice(0, MAX_ITEMS).flatMap((line) => {
        const item = parseItemInput({ nama: line.name, spesifikasi: line.spec, qty: line.qty, hargaJual: line.price });
        return item ? [item] : [];
      });
      instansi = source.klpd || source.pemohon || "";
      judul = `SPH ${instansi || source.requestId}`;
    }

    const counter = await db
      .collection<{ _id: string; seq: number }>("counters")
      .findOneAndUpdate({ _id: "procurement" }, { $inc: { seq: 1 } }, { upsert: true, returnDocument: "after" });
    if (!counter) throw new Error("Counter pengadaan tidak tersedia");

    const now = new Date();
    const doc: Procurement = {
      code: formatProcurementCode(counter.seq, now),
      judul,
      instansi,
      sphNumber: sphNumber || null,
      status: "BELUM",
      biayaLain: 0,
      items: inputs.map((input) => newItem(randomUUID(), input)),
      requests: [],
      history: [],
      version: 1,
      createdAt: now,
      updatedAt: now,
      updated_by: gate.session.fullName || gate.session.username || "Unknown",
    };
    const { insertedId } = await col.insertOne({ ...doc });
    return NextResponse.json({ data: { _id: String(insertedId), code: doc.code } }, { status: 201 });
  } catch (e) {
    if (isDuplicateKeyError(e)) {
      return NextResponse.json({ error: "SPH ini sudah punya pengadaan" }, { status: 409 });
    }
    console.error("Gagal membuat pengadaan", e);
    return NextResponse.json({ error: "Gagal membuat pengadaan" }, { status: 500 });
  }
}
