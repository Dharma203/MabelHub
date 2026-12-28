/**
 * Hitung ulang statusAkhir semua request dari status approval tiap barang (deriveFinalStatus).
 * Usulan sales murni (SPH Mandiri) dilewati: statusnya tidak bergantung barang.
 *
 *   npx ts-node -r tsconfig-paths/register -O '{"module":"commonjs"}' scripts/migrate-status-akhir.ts          # dry-run
 *   npx ts-node -r tsconfig-paths/register -O '{"module":"commonjs"}' scripts/migrate-status-akhir.ts --apply
 *
 * Aman dijalankan ulang. updatedAt tidak diubah (grafik SPH per bulan memakainya). Perubahan dicatat ke eproc_history.
 */
import fs from "fs";
import path from "path";
import { MongoClient } from "mongodb";

for (const line of fs.readFileSync(path.join(__dirname, "..", ".env.local"), "utf8").split(/\r?\n/)) {
  const m = /^([A-Z0-9_]+)=(.*)$/.exec(line);
  if (m) process.env[m[1]] ??= m[2].replace(/^["']|["']$/g, "");
}

import { deriveFinalStatus } from "../src/lib/approval-edit";
import { SALES_PROPOSAL_SOURCE } from "../src/lib/sales-proposal";

const apply = process.argv.includes("--apply");

(async () => {
  const client = await new MongoClient(process.env.MONGODB_URI as string).connect();
  const db = client.db(process.env.MONGODB_DB);
  const col = db.collection("eproc_requests");
  const docs = await col.find({}, { projection: { requestId: 1, items: 1, statusAkhir: 1, source: 1, usulanSales: 1, updatedAt: 1, sphReleasedAt: 1 } }).toArray();

  const tally = new Map<string, number>();
  let skipped = 0;
  const now = new Date();
  for (const d of docs) {
    if (d.source === SALES_PROPOSAL_SOURCE && d.usulanSales) { skipped++; continue; }
    const next = deriveFinalStatus(Array.isArray(d.items) ? d.items : []);
    const prev = String(d.statusAkhir ?? "");
    if (next === prev) continue;
    const key = `${prev || "(kosong)"} -> ${next || "(kosong)"}`;
    tally.set(key, (tally.get(key) ?? 0) + 1);
    console.log(`${d.requestId}: ${key}`);
    if (!apply) continue;
    await col.updateOne({ _id: d._id }, { $set: { statusAkhir: next, ...(next === "RILIS SPH" && !d.sphReleasedAt ? { sphReleasedAt: d.updatedAt ?? now } : {}) } });
    await db.collection("eproc_history").insertOne({
      requestId: d.requestId,
      action: `Status akhir: ${prev || "-"} -> ${next || "-"} (migrasi otomatis)`,
      at: now,
      by: "migrasi",
    });
  }
  console.log(`\n${[...tally].map(([k, n]) => `${n}x ${k}`).join("\n") || "Tidak ada yang berubah."}`);
  console.log(`Total ${docs.length}, dilewati (SPH Mandiri) ${skipped}. ${apply ? "DITERAPKAN" : "Dry-run, tambahkan --apply untuk menulis."}`);
  await client.close();
})();
