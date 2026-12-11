// Pakai sekali: node scripts/migrate-elektronik-split.cjs <NAMA_DB>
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

// 52 sub-kategori ELEKTRONIK lama, sudah divalidasi tanpa duplikat/kehilangan
const SPLIT = {
  ELEKTRONIK_HOME_USE: ["LAPTOP/NOTEBOOK","SMARTPHONE","SMARTWATCH","SMART TV","TABLET","HEADSET","SPEAKER","SOUND SYSTEM","MICROPHONE","WEBCAM","POWER BANK","CHARGER ADAPTER","VR HEADSET","GAME CONSOLE","SMART HOME DEVICE","AIR CONDITIONER","REFRIGERATOR","MICROWAVE OVEN","WASHING MACHINE","VACUUM CLEANER","ELECTRIC FAN","DISPENSER","SPEAKER PORTABLE"],
  ELEKTRONIK_OFFICE: ["DESKTOP PC","MONITOR","Monitor PC","PRINTER","SCANNER","PROYEKTOR","KEYBOARD","MOUSE","DOCKING STATION","COOLING PAD","GRAPHIC TABLET","DIGITAL PEN","BARCODE SCANNER","POS TERMINAL","PRINTER SCANNER","FLASH DRIVE/USB","STORAGE DEVICE","HARD DRIVE EXTERNAL"],
  ELEKTRONIK_INSTALASI: ["SERVER","ROUTER","MODEM","ACCESS POINT","SWITCH","FIREWALL","CCTV CAMERA","NETWORK CABLE","HDMI CABLE","AUDIO CABLE","POWER CABLE"],
};
const EXTRA_RECLASSIFICATIONS = {
  OTHER_PRODUCTS: ["UPS (UNINTERRUPTIBLE POWER SUPPLY)", "LED LAMP"],
};
const RECLASSIFICATIONS = { ...SPLIT, ...EXTRA_RECLASSIFICATIONS };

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

  const total = Object.values(SPLIT).reduce((a, l) => a + l.length, 0);
  if (total !== 52) throw new Error(`Internal: total split ${total}, harus 52`);

  const seedPath = path.join(__dirname, "category-mappings.seed.json");
  const seed = JSON.parse(fs.readFileSync(seedPath, "utf8").replace(/^\uFEFF/, ""));
  const byKey = {};
  for (const [group, items] of Object.entries(RECLASSIFICATIONS)) {
    for (const item of items) byKey[toKey(item)] = group;
  }
  if (seed.some((row) => row.group === "ELEKTRONIK" && !byKey[toKey(row.subKategori)])) {
    throw new Error("Seed masih memiliki kategori ELEKTRONIK yang belum diklasifikasikan");
  }
  let patched = 0;
  for (const row of seed) {
    if (byKey[toKey(row.subKategori)] && row.group !== byKey[toKey(row.subKategori)]) patched++;
  }

  const client = await new MongoClient(uri).connect();
  try {
    const db = client.db(dbName);
    const allKeys = Object.values(RECLASSIFICATIONS).flat().map(toKey);
    const oldRows = await db.collection("category_mappings")
      .find({ group: "ELEKTRONIK" }, { projection: { subKategoriKey: 1 } })
      .toArray();
    const expectedKeys = new Set(allKeys);
    if (
      oldRows.length !== expectedKeys.size ||
      oldRows.some((row) => !expectedKeys.has(row.subKategoriKey))
    ) {
      throw new Error(`Preflight gagal: ditemukan ${oldRows.length} baris ELEKTRONIK DB, seharusnya ${expectedKeys.size} sesuai seed`);
    }

    // 1) pindahkan dokumen category_mappings, PIC direset (perlu assign-pics ulang)
    let moved = 0;
    for (const [group, items] of Object.entries(RECLASSIFICATIONS)) {
      const keys = items.map(toKey);
      const res = await db.collection("category_mappings").updateMany(
        { subKategoriKey: { $in: keys } },
        { $set: { group, picUtamaId: null, picBackupId: null, updatedAt: new Date() } },
      );
      if (res.matchedCount !== keys.length) {
        throw new Error(`Preflight berubah untuk ${group}: ${res.matchedCount} baris cocok, seharusnya ${keys.length}`);
      }
      console.log(`${group}: ${res.matchedCount} baris dipindah`);
      moved += res.matchedCount;
    }
    const sisa = await db.collection("category_mappings").countDocuments({ group: "ELEKTRONIK" });
    console.log(`Total dipindah: ${moved} (52 sub-grup Elektronik + 2 OTHER_PRODUCTS). Sisa bergrup ELEKTRONIK (harus 0): ${sisa}`);

    // 2) admin.elektronik & admin.main: ganti kategori ELEKTRONIK -> 3 kategori baru
    const newCats = Object.keys(SPLIT);
    for (const username of ["admin.elektronik", "admin.main"]) {
      const found = await db.collection("users").findOne({ username });
      if (!found) { console.log(`User "${username}" tidak ditemukan, lewati`); continue; }
      await db.collection("users").updateOne({ username }, { $pull: { specialistCategories: "ELEKTRONIK" } });
      await db.collection("users").updateOne(
        { username },
        { $addToSet: { specialistCategories: { $each: newCats } }, $set: { updatedAt: new Date() } },
      );
      const u = await db.collection("users").findOne({ username }, { projection: { specialistCategories: 1 } });
      console.log(`User "${username}" -> specialistCategories: ${JSON.stringify(u.specialistCategories)}`);
    }

    // 3) perbarui file seed lokal supaya tetap jadi sumber kebenaran
    for (const row of seed) {
      const group = byKey[toKey(row.subKategori)];
      if (group) row.group = group;
    }
    fs.writeFileSync(seedPath, JSON.stringify(seed, null, 2) + "\n");
    console.log(`File seed.json: ${patched} baris diperbarui`);

    console.log("\nLangkah selanjutnya: jalankan assign-pics.cjs untuk ketiga sub-grup Elektronik.");
  } finally {
    await client.close();
  }
}

main().catch((e) => { console.error(e.message); process.exit(1); });
