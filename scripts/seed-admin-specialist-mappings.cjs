// Pakai: node scripts/seed-admin-specialist-mappings.cjs <NAMA_DB>
// Mengisi mapping dari keadaan sekarang. Utama = kategori milik user (PIC utama),
// Other = kategori lain milik user + kategori tempat ia menjadi PIC backup.
// Mapping yang sudah ada tidak ditimpa.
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

const GROUPS = ["MEUBELAIR", "ELEKTRONIK_HOME_USE", "ELEKTRONIK_OFFICE", "ELEKTRONIK_INSTALASI", "MAIN_PRODUCT", "LAINNYA_MAIN_PRODUCT", "OTHER_PRODUCTS"];

async function main() {
  ({ default: fs } = await import("node:fs"));
  ({ default: path } = await import("node:path"));
  ({ MongoClient } = await import("mongodb"));
  loadEnv(path.join(process.cwd(), ".env.local"));

  const uri = process.env.MONGODB_URI;
  const dbName = process.env.MONGODB_DB;
  if (!uri || !dbName) throw new Error("MONGODB_URI / MONGODB_DB tidak ditemukan. Jalankan dari root project.");
  if (process.argv[2] !== dbName) {
    throw new Error(`DB target adalah "${dbName}". Jalankan ulang dengan argumen "${dbName}" untuk konfirmasi.`);
  }

  const client = await new MongoClient(uri).connect();
  try {
    const db = client.db(dbName);
    const col = db.collection("admin_specialist_mappings");
    await col.createIndex({ userId: 1 }, { unique: true });

    const users = await db.collection("users").find({ role: "ADMIN_SPECIALIST" }).toArray();
    const by = { _id: "system", name: "Seed data awal" };

    for (const u of users) {
      const userId = String(u._id);
      const own = (u.specialistCategories ?? []).filter((c) => GROUPS.includes(c));
      if (own.length === 0) {
        console.log(`${u.username}: tidak punya kategori, dilewati`);
        continue;
      }
      const primaryOf = await db.collection("category_mappings").distinct("group", { picUtamaId: userId });
      const backupOf = await db.collection("category_mappings").distinct("group", { picBackupId: userId });
      const utama = own.find((c) => primaryOf.includes(c)) ?? own[0];
      const others = GROUPS.filter((c) => c !== utama && (own.includes(c) || backupOf.includes(c)));

      const now = new Date();
      const res = await col.updateOne(
        { userId },
        {
          $setOnInsert: {
            userId,
            spesialisasiUtama: utama,
            otherSpesialisasi: others,
            created_at: now,
            created_by: by,
            updated_at: now,
            updated_by: by,
          },
        },
        { upsert: true },
      );
      console.log(`${u.username}: ${utama} + [${others.join(", ")}] ${res.upsertedCount ? "ditambahkan" : "sudah ada, dilewati"}`);
    }
  } finally {
    await client.close();
  }
}

main().catch((e) => { console.error(e.message); process.exit(1); });
