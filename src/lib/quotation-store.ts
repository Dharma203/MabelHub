import type { Db } from "mongodb";

export const QUOTATION_COLLECTION = "eproc_quotations";
const COUNTER_COLLECTION = "counters";
const COUNTER_ID = "sph_quotation";

export type QuotationDoc = {
  requestId: string;
  perusahaan: string;
  seq: number;
  number: string;
  issuedAt: Date;
  issuedById: string;
};

export async function ensureQuotationIndexes(db: Db) {
  await db.collection(QUOTATION_COLLECTION).createIndex({ requestId: 1, perusahaan: 1 }, { unique: true });
}

/** Satu nomor per (request, penyedia); urutan nomor dibagi semua penyedia. */
export async function getOrIssueQuotation(
  db: Db,
  requestId: string,
  perusahaan: string,
  userId: string,
  formatNumber: (seq: number, date: Date) => string,
): Promise<QuotationDoc> {
  const col = db.collection<QuotationDoc>(QUOTATION_COLLECTION);
  const existing = await col.findOne({ requestId, perusahaan });
  if (existing) return existing;

  const counter = await db
    .collection<{ _id: string; seq: number }>(COUNTER_COLLECTION)
    .findOneAndUpdate({ _id: COUNTER_ID }, { $inc: { seq: 1 } }, { upsert: true, returnDocument: "after" });
  if (!counter) throw new Error("Counter nomor surat tidak tersedia");

  const issuedAt = new Date();
  const doc: QuotationDoc = {
    requestId,
    perusahaan,
    seq: counter.seq,
    number: formatNumber(counter.seq, issuedAt),
    issuedAt,
    issuedById: userId,
  };

  try {
    await col.insertOne({ ...doc });
    return doc;
  } catch (e) {
    // Dua permintaan bersamaan: pakai nomor yang lebih dulu tersimpan.
    if ((e as { code?: number }).code !== 11000) throw e;
    const winner = await col.findOne({ requestId, perusahaan });
    if (!winner) throw e;
    return winner;
  }
}
