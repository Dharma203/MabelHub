// Pakai: node scripts/assign-pics.cjs <NAMA_DB> <GROUP> <username_utama> [username_backup]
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
const ELEKTRONIK_FAMILY = ["ELEKTRONIK_HOME_USE", "ELEKTRONIK_OFFICE", "ELEKTRONIK_INSTALASI"];
const backupFamily = (group) => (ELEKTRONIK_FAMILY.includes(group) ? ELEKTRONIK_FAMILY : [group]);

async function findPic(db, username, group, label, allowed) {
  const u = await db.collection("users").findOne({ username: username.trim().toLowerCase() });
  if (!u) throw new Error(`${label} "${username}" tidak ditemukan`);
  const cats = u.specialistCategories ?? [];
  if (u.isActive === false || u.role !== "ADMIN_SPECIALIST" || !cats.some((c) => allowed.includes(c))) {
    const scope = allowed.length > 1 ? `salah satu dari ${allowed.join(", ")}` : group;
    throw new Error(`${label} "${username}" harus Admin Specialist aktif untuk grup ${scope}`);
  }
  return String(u._id);
}

async function main() {
  ({ default: fs } = await import("node:fs"));
  ({ default: path } = await import("node:path"));
  ({ MongoClient } = await import("mongodb"));
  loadEnv(path.join(process.cwd(), ".env.local"));

  const [dbArg, group, utamaName, backupName] = process.argv.slice(2);
  const uri = process.env.MONGODB_URI;
  const dbName = process.env.MONGODB_DB;
  if (!uri || !dbName) throw new Error("MONGODB_URI / MONGODB_DB tidak ditemukan. Jalankan dari root project.");
  if (dbArg !== dbName) throw new Error(`DB target adalah "${dbName}". Jalankan ulang dengan argumen "${dbName}" untuk konfirmasi.`);
  if (!GROUPS.includes(group) || !utamaName) {
    throw new Error("Pemakaian: node scripts/assign-pics.cjs <NAMA_DB> <GROUP> <username_utama> [username_backup]");
  }

  const client = await new MongoClient(uri).connect();
  try {
    const db = client.db(dbName);
    const utama = await findPic(db, utamaName, group, "PIC utama", [group]);
    const backup = backupName ? await findPic(db, backupName, group, "PIC backup", backupFamily(group)) : null;
    if (backup && backup === utama) throw new Error("PIC utama dan backup tidak boleh orang yang sama");

    const res = await db.collection("category_mappings").updateMany(
      { group },
      { $set: { picUtamaId: utama, picBackupId: backup, picBackupIds: backup ? [backup] : [], updatedAt: new Date() } },
    );
    console.log(`Grup ${group}: ${res.modifiedCount} dari ${res.matchedCount} pemetaan diperbarui`);
  } finally {
    await client.close();
  }
}

main().catch((e) => { console.error(e.message); process.exit(1); });