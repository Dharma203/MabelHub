/**
 * Pecah sub-kategori "GENSET (GENERATOR SET)" menjadi Open dan Silent (PIC dan grup disalin).
 * Uji dulu:  node --env-file=.env.local scripts/split-genset-subcategory.js
 * Jalankan:  node --env-file=.env.local scripts/split-genset-subcategory.js --apply
 */
// eslint-disable-next-line @typescript-eslint/no-require-imports -- skrip Node CommonJS
const { MongoClient } = require("mongodb");

const OLD = "GENSET (GENERATOR SET)";
const NEW = ["GENSET OPEN", "GENSET SILENT"];
const toKey = (s) => s.trim().toLowerCase().replace(/\s+/g, " ");

async function main() {
  const apply = process.argv.includes("--apply");
  const client = await new MongoClient(process.env.MONGODB_URI).connect();
  try {
    const col = client.db(process.env.MONGODB_DB).collection("category_mappings");
    const old = await col.findOne({ subKategoriKey: toKey(OLD) });
    if (!old) return console.log(`"${OLD}" tidak ditemukan; tidak ada yang diubah.`);
    const { _id, ...base } = old;
    const now = new Date();
    for (const subKategori of NEW) {
      const subKategoriKey = toKey(subKategori);
      console.log(`${apply ? "Tambah" : "[uji] akan menambah"}: ${subKategori} (${base.group})`);
      if (apply) {
        await col.updateOne(
          { subKategoriKey },
          { $setOnInsert: { ...base, subKategori, subKategoriKey, aktif: true, createdAt: now, updatedAt: now } },
          { upsert: true },
        );
      }
    }
    // Kategori barang dibaca dari mapping aktif, jadi nama lama tetap aktif selama masih dipakai request.
    const used = await client.db(process.env.MONGODB_DB).collection("eproc_requests").countDocuments({ "items.subKategori": OLD });
    if (used > 0) return console.log(`"${OLD}" dipakai ${used} request; dibiarkan aktif.`);
    console.log(`${apply ? "Nonaktifkan" : "[uji] akan menonaktifkan"}: ${OLD}`);
    if (apply) await col.updateOne({ _id }, { $set: { aktif: false, updatedAt: now } });
  } finally {
    await client.close();
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
