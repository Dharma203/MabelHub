/**
 * Ubah requestId lama (REQ-<ms>-<hex> atau `001-BEF-18122026-UNTE`) ke format `001-BEF-181226-UNTE`, urut createdAt.
 * Nomor urut format `NNN-` lama dipertahankan. Kode sales = hasil uniqueSalesCodes (sama dengan migrate-sales-code.ts).
 * Ikut memperbarui eproc_quotations, eproc_history, notifications, contracts.requestIds.
 *
 *   npx ts-node -r tsconfig-paths/register -O '{"module":"commonjs"}' scripts/migrate-request-id.ts          # dry-run
 *   npx ts-node -r tsconfig-paths/register -O '{"module":"commonjs"}' scripts/migrate-request-id.ts --apply
 *
 * Hanya id format lama yang diubah (tanggal 8 digit / REQ-), jadi aman dijalankan ulang. Peta lama->baru ditulis ke stdout.
 */
import fs from "fs";
import path from "path";
import { MongoClient, ObjectId } from "mongodb";

for (const line of fs.readFileSync(path.join(__dirname, "..", ".env.local"), "utf8").split(/\r?\n/)) {
  const m = /^([A-Z0-9_]+)=(.*)$/.exec(line);
  if (m) process.env[m[1]] ??= m[2].replace(/^["']|["']$/g, "");
}

import { formatRequestId, uniqueSalesCodes } from "../src/lib/request-id";

const apply = process.argv.includes("--apply");

(async () => {
  const client = await new MongoClient(process.env.MONGODB_URI as string).connect();
  const db = client.db(process.env.MONGODB_DB);
  const counters = db.collection<{ _id: string; seq: number }>("counters");
  let seq = (await counters.findOne({ _id: "eproc_request" }))?.seq ?? 0;

  const allUsers = await db.collection("users").find({}, { projection: { fullName: 1 } }).sort({ createdAt: 1, _id: 1 }).toArray();
  const codeOf = new Map(uniqueSalesCodes(allUsers.map((u) => String(u.fullName ?? ""))).map((c, i) => [String(allUsers[i]._id), c]));

  const docs = await db
    .collection("eproc_requests")
    .find({ requestId: { $regex: /^(REQ-|\d+-[A-Z0-9]+-\d{6,8}-[A-Z0-9]+$)/ } })
    .sort({ createdAt: 1, _id: 1 })
    .toArray();

  const map = new Map<string, string>();
  for (const d of docs) {
    const uid = String(d.assignedTo?.userId ?? d.createdBy?.userId ?? "");
    const user = ObjectId.isValid(uid) ? await db.collection("users").findOne({ _id: new ObjectId(uid) }) : null;
    const fullName = String(user?.fullName ?? d.assignedTo?.fullName ?? d.requestor ?? "");
    const date = new Date(d.createdAt ?? d.tanggalSubmit);
    const oldSeq = /^(\d+)-/.exec(String(d.requestId))?.[1];
    const id = formatRequestId({ seq: oldSeq ? Number(oldSeq) : ++seq, sales: { fullName, salesCode: user ? codeOf.get(String(user._id)) : undefined }, date, pemohon: String(d.pemohon ?? "") });
    if (id === d.requestId) continue;
    map.set(String(d.requestId), id);
    console.log(`${d.requestId}  ->  ${id}   (${d.pemohon} / ${fullName})`);
  }

  if (apply && map.size) {
    const swap = (s: string) => [...map].reduce((acc, [from, to]) => acc.replaceAll(from, to), s);
    for (const col of ["eproc_requests", "eproc_quotations", "eproc_history"]) {
      await db.collection(col).bulkWrite(
        [...map].map(([from, to]) => ({ updateMany: { filter: { requestId: from }, update: { $set: { requestId: to } } } })),
      );
    }
    for (const n of await db.collection("notifications").find({ $or: [{ requestId: { $in: [...map.keys()] } }, { message: { $regex: /REQ-|\d{6,8}-/ } }, { link: { $regex: /REQ-|\d{6,8}-/ } }] }).toArray()) {
      const set: Record<string, string> = {};
      if (n.requestId) set.requestId = map.get(n.requestId) ?? n.requestId;
      if (n.message) set.message = swap(String(n.message));
      if (n.link) set.link = swap(String(n.link));
      await db.collection("notifications").updateOne({ _id: n._id }, { $set: set });
    }
    for (const c of await db.collection("contracts").find({ requestIds: { $in: [...map.keys()] } }).toArray()) {
      await db.collection("contracts").updateOne({ _id: c._id }, { $set: { requestIds: c.requestIds.map((r: unknown) => map.get(String(r)) ?? r) } });
    }
    await counters.updateOne({ _id: "eproc_request" }, { $set: { seq } }, { upsert: true });
  }
  console.log(`${map.size} request ${apply ? "diubah" : "(dry-run, tidak ada yang diubah)"}`);
  await client.close();
})();
