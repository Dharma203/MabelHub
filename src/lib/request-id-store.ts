import { ObjectId, type Db } from "mongodb";

import { formatRequestId } from "@/lib/request-id";

/**
 * requestId baru untuk semua dokumen eproc_requests (Form Quotation dan SPH Mandiri). Satu counter
 * bersama, jadi nomor urutnya tidak mungkin tabrakan.
 */
export async function nextRequestId(db: Db, sales: { userId: string; fullName: string }, pemohon: string): Promise<string> {
  const counter = await db
    .collection<{ _id: string; seq: number }>("counters")
    .findOneAndUpdate({ _id: "eproc_request" }, { $inc: { seq: 1 } }, { upsert: true, returnDocument: "after" });
  if (!counter?.seq) throw new Error("Counter nomor request tidak tersedia");
  const user = ObjectId.isValid(sales.userId)
    ? await db.collection("users").findOne({ _id: new ObjectId(sales.userId) }, { projection: { salesCode: 1 } })
    : null;
  return formatRequestId({
    seq: counter.seq,
    sales: { fullName: sales.fullName, salesCode: user?.salesCode as string | undefined },
    date: new Date(),
    pemohon,
  });
}
