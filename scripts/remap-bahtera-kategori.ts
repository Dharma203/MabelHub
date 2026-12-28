/**
 * Petakan ulang kategori produk Bahtera Arta / Efisien di katalog_produk memakai aturan inaproc-classify.cjs.
 * Hanya produk yang namanya cocok dengan aturan dan sub kategorinya berbeda yang diubah.
 *
 *   JITI_ALIAS='{"@":"<root>/src"}' npx jiti scripts/remap-bahtera-kategori.ts          # dry-run
 *   JITI_ALIAS='{"@":"<root>/src"}' npx jiti scripts/remap-bahtera-kategori.ts --apply  # tulis + backup
 */
import fs from "fs";
import path from "path";
import { MongoClient } from "mongodb";
import XLSX from "xlsx-js-style";
import { catalogCategoryFor, categoryLabel } from "../src/lib/roles";
import { toKey } from "../src/lib/category-mapping";
import { buildSpecDetail } from "../src/lib/katalog-spec-parser";
import { PRODUCT_SPEC_REGISTRY } from "../src/lib/katalog-specs";
// eslint-disable-next-line @typescript-eslint/no-require-imports -- modul CommonJS bersama skrip scrape
const { classify } = require("./inaproc-classify.cjs");

for (const line of fs.readFileSync(path.join(__dirname, "..", ".env.local"), "utf8").split(/\r?\n/)) {
  const m = /^([A-Z0-9_]+)=(.*)$/.exec(line);
  if (m) process.env[m[1]] ??= m[2].replace(/^["']|["']$/g, "");
}
const OUT = path.join(__dirname, "output");

/** Teks spesifikasi asli per link, dari Excel hasil scrape. */
function specByLink() {
  const map = new Map<string, string>();
  for (const f of fs.readdirSync(OUT).filter((n) => /^bahtera.*-katalog-.*\.xlsx$/.test(n))) {
    const wb = XLSX.readFile(path.join(OUT, f));
    const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(wb.Sheets["Template Produk"], { defval: "" });
    const links = XLSX.utils.sheet_to_json<Record<string, string>>(wb.Sheets["Link Sumber"]);
    rows.forEach((r, i) => {
      const key = Object.keys(r).find((k) => /^spesifikasi/i.test(k));
      if (key) map.set(links[i]["Link Produk"], String(r[key]));
    });
  }
  return map;
}

async function main() {
  const client = await new MongoClient(process.env.MONGODB_URI as string).connect();
  try {
    const db = client.db(process.env.MONGODB_DB);
    const col = db.collection("katalog_produk");
    const maps = new Map((await db.collection("category_mappings").find({ aktif: true }).toArray()).map((d) => [toKey(d.subKategori), d]));
    const docs = await col.find({ $or: [{ linkBahteraArta: { $gt: "" } }, { linkBahteraEfisien: { $gt: "" } }] }).toArray();
    const specs = specByLink();
    const changes = [];
    for (const d of docs) {
      const cls = classify(d.namaProduk, "", {}, toKey);
      if (cls.by !== "nama") continue;
      const map = cls.sub ? maps.get(toKey(cls.sub)) : null;
      if (cls.sub && !map) throw new Error(`Sub kategori ${cls.sub} tidak aktif`);
      const subKategori: string = map?.subKategori ?? "Others";
      const group: string = map?.group ?? "MAIN_PRODUCT_DAN_LAINNYA";
      const kategori = catalogCategoryFor(categoryLabel(group), d.namaProduk);
      if (subKategori === d.subKategori && kategori === d.kategori) continue;
      const spec = specs.get(d.linkBahteraArta || d.linkBahteraEfisien);
      const sub = PRODUCT_SPEC_REGISTRY.flatMap((c) => c.subcategories).find((s) => toKey(s.name) === toKey(subKategori));
      const detail = spec ? buildSpecDetail(spec, sub ? [...sub.informasiUtama, ...sub.informasiLainnya] : []).detail : null;
      changes.push({ d, set: { kategori, subKategori, ...(detail ? { spesifikasiDetail: detail } : {}), updatedAt: new Date().toISOString() } });
      console.log(`${d.kategori} > ${d.subKategori}  =>  ${kategori} > ${subKategori}${detail ? "" : " [spek tetap]"} | ${d.namaProduk}`);
    }
    console.log(`${changes.length} dari ${docs.length} produk berubah.`);
    if (!process.argv.includes("--apply")) return console.log("Dry-run. Tambahkan --apply untuk menulis.");
    if (!changes.length) return;
    const backup = path.join(OUT, `backup-remap-bahtera-${Date.now()}.json`);
    fs.writeFileSync(backup, JSON.stringify(changes.map(({ d }) => ({ _id: d._id, namaProduk: d.namaProduk, kategori: d.kategori, subKategori: d.subKategori, spesifikasiDetail: d.spesifikasiDetail, updatedAt: d.updatedAt })), null, 1));
    const r = await col.bulkWrite(changes.map(({ d, set }) => ({ updateOne: { filter: { _id: d._id, subKategori: d.subKategori }, update: { $set: set } } })));
    console.log(`Diubah: ${r.modifiedCount}. Backup: ${backup}`);
  } finally {
    await client.close();
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
