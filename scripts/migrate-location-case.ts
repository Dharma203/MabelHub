/**
 * Ubah nama kabupaten/kota & provinsi dari KAPITAL SEMUA ke huruf awal kapital ("Kabupaten Aceh Barat"),
 * termasuk eproc_requests.lokasi dan usulanSales.lokasi yang berisi nama wilayah atau label "NAMA, PROVINSI X" lama (beda huruf diabaikan).
 * Teks bebas yang bukan nama wilayah resmi (mis. "Bandung") tidak diubah.
 *
 *   npx ts-node -r tsconfig-paths/register -O '{"module":"commonjs"}' scripts/migrate-location-case.ts          # dry-run
 *   npx ts-node -r tsconfig-paths/register -O '{"module":"commonjs"}' scripts/migrate-location-case.ts --apply
 *
 * Aman diulang. scripts/location.seed.json ikut ditulis ulang saat --apply.
 */
import fs from "fs";
import path from "path";
import { MongoClient } from "mongodb";

for (const line of fs.readFileSync(path.join(__dirname, "..", ".env.local"), "utf8").split(/\r?\n/)) {
  const m = /^([A-Z0-9_]+)=(.*)$/.exec(line);
  if (m) process.env[m[1]] ??= m[2].replace(/^["']|["']$/g, "");
}

import { titleCaseWilayah as tc } from "../src/lib/location";

const apply = process.argv.includes("--apply");

(async () => {
  const client = await new MongoClient(process.env.MONGODB_URI as string).connect();
  const db = client.db(process.env.MONGODB_DB);
  const provinces = await db.collection("province").find().toArray();
  const locations = await db.collection("location").find().toArray();
  const provName = new Map(provinces.map((p) => [String(p._id), String(p.name)]));

  // Nilai lokasi lama (huruf kapital, dengan/tanpa ", PROVINSI X") -> nilai baru. Kunci dibandingkan tanpa beda huruf.
  const labels = new Map<string, string>();
  for (const l of locations) {
    const name = String(l.name);
    labels.set(name.toUpperCase(), tc(name));
    const prov = provName.get(String(l.province_id));
    if (prov) labels.set(`${name}, PROVINSI ${prov}`.toUpperCase(), `${tc(name)}, Provinsi ${tc(prov)}`);
  }
  const fix = (v: unknown) => {
    const next = typeof v === "string" ? labels.get(v.trim().toUpperCase()) : undefined;
    return next && next !== v ? next : undefined;
  };

  const col = db.collection("eproc_requests");
  const reqs = (await col.find({}, { projection: { lokasi: 1, "usulanSales.lokasi": 1 } }).toArray()).filter(
    (d) => fix(d.lokasi) || fix(d.usulanSales?.lokasi),
  );
  const changedLoc = locations.filter((l) => tc(String(l.name)) !== l.name);
  const changedProv = provinces.filter((p) => tc(String(p.name)) !== p.name);
  console.log(`province ${changedProv.length}/${provinces.length}, location ${changedLoc.length}/${locations.length}, eproc_requests.lokasi ${reqs.length}`);
  for (const l of changedLoc.slice(0, 3)) console.log(`  ${l.name}  ->  ${tc(String(l.name))}`);

  if (apply) {
    if (changedProv.length) await db.collection("province").bulkWrite(changedProv.map((p) => ({ updateOne: { filter: { _id: p._id }, update: { $set: { name: tc(String(p.name)) } } } })));
    if (changedLoc.length) await db.collection("location").bulkWrite(changedLoc.map((l) => ({ updateOne: { filter: { _id: l._id }, update: { $set: { name: tc(String(l.name)) } } } })));
    if (reqs.length)
      await col.bulkWrite(
        reqs.map((d) => ({
          updateOne: {
            filter: { _id: d._id },
            update: { $set: { ...(fix(d.lokasi) && { lokasi: fix(d.lokasi) }), ...(fix(d.usulanSales?.lokasi) && { "usulanSales.lokasi": fix(d.usulanSales?.lokasi) }) } },
          },
        })),
      );
    const seedPath = path.join(__dirname, "location.seed.json");
    const seed = JSON.parse(fs.readFileSync(seedPath, "utf8")) as { kode: string; name: string; province: string }[];
    fs.writeFileSync(seedPath, "[\n" + seed.map((r) => "  " + JSON.stringify({ kode: r.kode, name: tc(r.name), province: tc(r.province) })).join(",\n") + "\n]\n");
  }
  console.log(apply ? "selesai diubah" : "(dry-run, tidak ada yang diubah)");
  await client.close();
})();
