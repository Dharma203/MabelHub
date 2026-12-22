/**
 * Isi ulang users.salesCode dari huruf awal tiap kata fullName (unik, bentrok diberi angka).
 *
 *   npx ts-node -r tsconfig-paths/register -O '{"module":"commonjs"}' scripts/migrate-sales-code.ts          # dry-run
 *   npx ts-node -r tsconfig-paths/register -O '{"module":"commonjs"}' scripts/migrate-sales-code.ts --apply
 *
 * Urutan createdAt: user terlama dapat kode polos. Menimpa salesCode yang sudah ada.
 */
import fs from "fs";
import path from "path";
import { MongoClient } from "mongodb";

for (const line of fs.readFileSync(path.join(__dirname, "..", ".env.local"), "utf8").split(/\r?\n/)) {
  const m = /^([A-Z0-9_]+)=(.*)$/.exec(line);
  if (m) process.env[m[1]] ??= m[2].replace(/^["']|["']$/g, "");
}

import { uniqueSalesCodes } from "../src/lib/request-id";

const apply = process.argv.includes("--apply");

(async () => {
  const client = await new MongoClient(process.env.MONGODB_URI as string).connect();
  const users = client.db(process.env.MONGODB_DB).collection("users");
  const docs = await users.find({}, { projection: { fullName: 1, salesCode: 1, role: 1 } }).sort({ createdAt: 1, _id: 1 }).toArray();
  const codes = uniqueSalesCodes(docs.map((d) => String(d.fullName ?? "")));
  docs.forEach((d, i) => console.log(`${String(d.role).padEnd(18)} ${String(d.fullName).padEnd(30)} ${d.salesCode ?? "-"}  ->  ${codes[i]}`));
  if (apply) await users.bulkWrite(docs.map((d, i) => ({ updateOne: { filter: { _id: d._id }, update: { $set: { salesCode: codes[i] } } } })));
  console.log(`${docs.length} user ${apply ? "diubah" : "(dry-run, tidak ada yang diubah)"}`);
  await client.close();
})();
