// Pakai: node scripts/check-category-drift.cjs   (hanya membaca)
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

const toKey = (s) => s.trim().toLowerCase().replace(/\s+/g, " ");

async function main() {
  ({ default: fs } = await import("node:fs"));
  ({ default: path } = await import("node:path"));
  ({ MongoClient } = await import("mongodb"));
  loadEnv(path.join(process.cwd(), ".env.local"));

  const uri = process.env.MONGODB_URI;
  const dbName = process.env.MONGODB_DB;
  if (!uri || !dbName) throw new Error("MONGODB_URI / MONGODB_DB tidak ditemukan. Jalankan dari root project.");

  const raw = fs.readFileSync(path.join(__dirname, "category-mappings.seed.json"), "utf8");
  const seed = JSON.parse(raw.replace(/^\uFEFF/, ""));

  const client = await new MongoClient(uri).connect();
  try {
    const rows = await client.db(dbName).collection("category_mappings").find({}).toArray();
    const byKey = new Map(rows.map((r) => [r.subKategoriKey, r]));
    const inFile = new Set(seed.map((r) => toKey(r.subKategori)));
    let bad = 0;

    for (const s of seed) {
      const d = byKey.get(toKey(s.subKategori));
      if (!d) { console.log(`HILANG di DB     : ${s.subKategori}`); bad++; }
      else if (d.group !== s.group) { console.log(`BEDA GRUP        : ${s.subKategori} (file ${s.group}, DB ${d.group})`); bad++; }
    }
    for (const d of rows) {
      if (!inFile.has(d.subKategoriKey)) { console.log(`TIDAK ADA DI FILE: ${d.subKategori}`); bad++; }
    }
    console.log(bad ? `\n${bad} ketidaksesuaian di DB "${dbName}"` : `OK: ${seed.length} baris file cocok dengan DB "${dbName}"`);
  } finally {
    await client.close();
  }
}

main().catch((e) => {
  console.error(e.message);
  process.exit(1);
});