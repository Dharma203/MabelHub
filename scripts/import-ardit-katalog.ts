/**
 * Impor Excel hasil scrape inaproc ke katalog_produk (foto diunggah ke storage/S3).
 * Memakai logika yang sama dengan API import (src/lib/katalog-import.ts), tanpa login.
 *
 *   npx ts-node scripts/import-ardit-katalog.ts <file.xlsx>                  # dry-run
 *   npx ts-node scripts/import-ardit-katalog.ts <file.xlsx> --apply --limit 5
 *   npx ts-node scripts/import-ardit-katalog.ts <file.xlsx> --apply          # semua yang belum ada
 *
 * Produk yang link penyedianya (linkArdit/linkMabel/linkMekar) sudah ada di database dilewati, jadi aman dijalankan ulang.
 */
import fs from "fs";
import path from "path";
import { MongoClient } from "mongodb";

for (const line of fs.readFileSync(path.join(__dirname, "..", ".env.local"), "utf8").split(/\r?\n/)) {
  const m = /^([A-Z0-9_]+)=(.*)$/.exec(line);
  if (m) process.env[m[1]] ??= m[2].replace(/^["']|["']$/g, "");
}

import { parseKatalogExcelFile } from "../src/lib/katalog-excel-helper";
import { importKatalogItems } from "../src/lib/katalog-import";

const BATCH = 25;

async function main() {
  const args = process.argv.slice(2);
  const file = args.find((a) => !a.startsWith("--") && a.endsWith(".xlsx"));
  if (!file) throw new Error("Pakai: ts-node scripts/import-ardit-katalog.ts <file.xlsx> [--provider ardit|mabel|mekar] [--apply] [--limit N]");
  const apply = args.includes("--apply");
  const pi = args.indexOf("--provider");
  const provider = pi >= 0 ? args[pi + 1] : "ardit";
  const linkKey = ({ ardit: "linkArdit", mabel: "linkMabel", mekar: "linkMekar" } as const)[provider as "ardit"];
  if (!linkKey) throw new Error("--provider harus ardit, mabel, atau mekar");
  const li = args.indexOf("--limit");
  const limit = li >= 0 ? Number(args[li + 1]) : Infinity;

  const buf = fs.readFileSync(file);
  const parsed = await parseKatalogExcelFile(new File([buf], path.basename(file)));
  console.log(`Excel: ${parsed.totalRows} baris, valid ${parsed.validItems.length}, tidak valid ${parsed.invalidItems.length}`);
  if (parsed.invalidItems.length) throw new Error("Ada baris tidak valid, perbaiki dulu.");

  const client = await new MongoClient(process.env.MONGODB_URI as string).connect();
  try {
    const db = client.db(process.env.MONGODB_DB);
    const existing = new Set(
      (await db.collection("katalog_produk").find({ [linkKey]: { $ne: "" } }, { projection: { [linkKey]: 1 } }).toArray()).map((d) => d[linkKey] as string),
    );
    const pending = parsed.validItems.filter((i) => !i[linkKey] || !existing.has(i[linkKey]));
    const alreadyThere = parsed.validItems.length - pending.length;
    const todo = pending.slice(0, limit);
    console.log(`DB ${process.env.MONGODB_DB}, storage ${process.env.STORAGE_DRIVER}: sudah ada ${alreadyThere}, akan diimpor ${todo.length}`);
    if (!apply) return console.log("Dry-run. Tambahkan --apply untuk menulis.");

    let total = 0;
    let fotoGagal = 0;
    for (let i = 0; i < todo.length; i += BATCH) {
      const r = await importKatalogItems(db, todo.slice(i, i + BATCH), `Import Inaproc (${provider})`);
      total += r.count;
      fotoGagal += r.fotoGagal;
      console.log(`  ${total}/${todo.length} masuk, foto gagal ${fotoGagal}`);
    }
    console.log(`Selesai: ${total} produk diimpor, ${fotoGagal} foto gagal.`);
  } finally {
    await client.close();
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
