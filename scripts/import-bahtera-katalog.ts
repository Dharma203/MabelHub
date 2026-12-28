/**
 * Impor Excel hasil scrape inaproc Bahtera Arta / Bahtera Efisien ke katalog_produk.
 * Link produk dibaca dari sheet "Link Sumber" karena template tidak punya kolomnya.
 *
 *   JITI_ALIAS='{"@":"./src"}' npx jiti scripts/import-bahtera-katalog.ts <file.xlsx>                  # dry-run
 *   JITI_ALIAS='{"@":"./src"}' npx jiti scripts/import-bahtera-katalog.ts <file.xlsx> --apply --limit 5
 *   JITI_ALIAS='{"@":"./src"}' npx jiti scripts/import-bahtera-katalog.ts <file.xlsx> --apply          # semua yang belum ada
 *
 * Produk yang link-nya sudah ada di database dilewati, jadi aman dijalankan ulang.
 */
import fs from "fs";
import path from "path";
import { MongoClient } from "mongodb";
import XLSX from "xlsx-js-style";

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
  if (!file) throw new Error("Pakai: ts-node scripts/import-bahtera-katalog.ts <file.xlsx> [--apply] [--limit N]");
  const apply = args.includes("--apply");
  const li = args.indexOf("--limit");
  const limit = li >= 0 ? Number(args[li + 1]) : Infinity;

  const buf = fs.readFileSync(file);
  const parsed = await parseKatalogExcelFile(new File([buf], path.basename(file)));
  console.log(`Excel: ${parsed.totalRows} baris, valid ${parsed.validItems.length}, tidak valid ${parsed.invalidItems.length}`);
  for (const i of parsed.invalidItems) console.warn(`  [LEWATI] baris ${i.rowNumber} ${i.namaProduk}: ${i.errors.join("; ")}`);

  const linkField = path.basename(file).startsWith("bahteraarta") ? "linkBahteraArta"
    : path.basename(file).startsWith("bahteraefisien") ? "linkBahteraEfisien" : null;
  if (!linkField) throw new Error("Nama file harus diawali bahteraarta atau bahteraefisien.");
  const sheet = XLSX.read(buf, { type: "buffer" }).Sheets["Link Sumber"];
  if (!sheet) throw new Error('Sheet "Link Sumber" tidak ada.');
  const links = XLSX.utils.sheet_to_json<Record<string, string>>(sheet);
  const items = parsed.validItems.map((item) => {
    const src = links[item.rowNumber - 2];
    if (String(src?.["Nama Produk"] ?? "").trim() !== item.namaProduk || !src?.["Link Produk"]) {
      throw new Error(`Link tidak cocok di baris ${item.rowNumber}: ${item.namaProduk}`);
    }
    return { ...item, [linkField]: src["Link Produk"] } as typeof item & Record<string, string>;
  });

  const client = await new MongoClient(process.env.MONGODB_URI as string).connect();
  try {
    const db = client.db(process.env.MONGODB_DB);
    const existing = new Set(
      (await db.collection("katalog_produk").find({ [linkField]: { $gt: "" } }, { projection: { [linkField]: 1 } }).toArray()).map((d) => d[linkField] as string),
    );
    const pending = items.filter((i) => !existing.has(i[linkField]));
    const alreadyThere = items.length - pending.length;
    const todo = pending.slice(0, limit);
    console.log(`DB ${process.env.MONGODB_DB}, storage ${process.env.STORAGE_DRIVER}: sudah ada ${alreadyThere}, akan diimpor ${todo.length}`);
    if (!apply) return console.log("Dry-run. Tambahkan --apply untuk menulis.");

    let total = 0;
    let fotoGagal = 0;
    for (let i = 0; i < todo.length; i += BATCH) {
      const r = await importKatalogItems(db, todo.slice(i, i + BATCH), `Import Inaproc (${linkField === "linkBahteraArta" ? "Bahtera Arta" : "Bahtera Efisien"})`);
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
