let fs;
let path;
let MongoClient;

function loadEnv(file) {
  if (!fs.existsSync(file)) return;
  for (const line of fs.readFileSync(file, "utf8").split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/);
    if (!m) continue;
    let value = m[2];
    if (/^(".*"|'.*')$/.test(value)) value = value.slice(1, -1);
    if (process.env[m[1]] === undefined) process.env[m[1]] = value;
  }
}
const GROUP = ["MEUBELAIR", "ELEKTRONIK_HOME_USE", "ELEKTRONIK_OFFICE", "ELEKTRONIK_INSTALASI", "MAIN_PRODUCT", "LAINNYA_MAIN_PRODUCT", "OTHER_PRODUCTS"];
const toKey = (s) => s.trim().toLowerCase().replace(/\s+/g, " ");

async function main() {
  const uri = process.env.MONGODB_URI;
  const dbName = process.env.MONGODB_DB;
  if (!uri || !dbName) {
    throw new Error("MONGODB_URI / MONGODB_DB tidak ditemukan. Jalankan dari root project (folder yang berisi .env.local).");
  }
  if (process.argv[2] !== dbName) {
    throw new Error(`DB target adalah "${dbName}". Jalankan ulang dengan argumen "${dbName}" untuk konfirmasi.`);
  }

  const raw = fs.readFileSync(path.join(__dirname, "category-mappings.seed.json"), "utf8");
  const seed = JSON.parse(raw.replace(/^\uFEFF/, ""));
  const bad = seed.filter((r) => !r.subKategori || !GROUP.includes(r.group));
  if (bad.length) throw new Error("Baris tidak valid: " + JSON.stringify(bad));

  const client = await new MongoClient(uri).connect();
  try {
    const col = client.db(dbName).collection("category_mappings");
    await col.createIndex({ subKategoriKey: 1 }, { unique: true });
    const now = new Date();
    let created = 0;
    for (const r of seed) {
      const res = await col.updateOne(
        { subKategoriKey: toKey(r.subKategori) },
        {
          $setOnInsert: {
            subKategori: r.subKategori.trim(),
            group: r.group,
            picUtamaId: null,
            picBackupId: null,
            aktif: true,
            createdAt: now,
          },
          $set: { updatedAt: now },
        },
        { upsert: true },
      );
      if (res.upsertedCount) created++;
    }
    console.log(`DB ${dbName}: ${created} baru, ${seed.length - created} sudah ada (tidak diubah)`);
  } finally {
    await client.close();
  }
}

(async () => {
  [{ default: fs }, { default: path }, { MongoClient }] = await Promise.all([
    import("node:fs"),
    import("node:path"),
    import("mongodb"),
  ]);
  loadEnv(path.join(process.cwd(), ".env.local"));
  await main();
})().catch((e) => {
  console.error(e.message);
  process.exit(1);
});