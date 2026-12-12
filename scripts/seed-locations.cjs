// Isi collection `province` dan `location` dari scripts/location.seed.json.
// Aman diulang: data yang sudah ada tidak diubah.
// Pakai: node scripts/seed-locations.cjs <nama-db>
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

const audit = (now) => ({
  created_at: now,
  created_by: "seed",
  updated_at: null,
  updated_by: null,
  deleted_at: null,
  deleted_by: null,
});

async function main() {
  const uri = process.env.MONGODB_URI;
  const dbName = process.env.MONGODB_DB;
  if (!uri || !dbName) {
    throw new Error("MONGODB_URI / MONGODB_DB tidak ditemukan. Jalankan dari root project (folder yang berisi .env.local).");
  }
  if (process.argv[2] !== dbName) {
    throw new Error(`DB target adalah "${dbName}". Jalankan ulang dengan argumen "${dbName}" untuk konfirmasi.`);
  }

  const seed = JSON.parse(fs.readFileSync(path.join(__dirname, "location.seed.json"), "utf8"));
  const client = await new MongoClient(uri).connect();
  try {
    const db = client.db(dbName);
    const provinces = db.collection("province");
    const locations = db.collection("location");
    await provinces.createIndex({ name: 1 }, { unique: true });
    await locations.createIndex({ kode: 1 }, { unique: true });
    const now = new Date();

    const names = [...new Set(seed.map((r) => r.province))];
    const provinceResult = await provinces.bulkWrite(
      names.map((name) => ({
        updateOne: { filter: { name }, update: { $setOnInsert: { name, ...audit(now) } }, upsert: true },
      })),
    );
    const ids = new Map((await provinces.find({}, { projection: { name: 1 } }).toArray()).map((p) => [p.name, p._id]));

    const locationResult = await locations.bulkWrite(
      seed.map(({ kode, name, province }) => ({
        updateOne: {
          filter: { kode },
          update: { $setOnInsert: { kode, name, province_id: ids.get(province), ...audit(now) } },
          upsert: true,
        },
      })),
    );

    console.log(`DB ${dbName}: ${provinceResult.upsertedCount}/${names.length} provinsi baru, ${locationResult.upsertedCount}/${seed.length} lokasi baru`);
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
