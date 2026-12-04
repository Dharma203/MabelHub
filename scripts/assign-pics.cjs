// Pakai: node scripts/assign-pics.cjs <NAMA_DB> <GROUP> <username_utama> [username_backup]
// eslint-disable-next-line @typescript-eslint/no-require-imports
const fs = require("node:fs");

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
loadEnv(`${process.cwd()}/.env.local`);

const GROUPS = ["MEUBELAIR", "ELEKTRONIK", "MAIN_PRODUCT", "OTHER_PRODUCTS"];

async function findPic(db, username, group, label) {
    const u = await db.collection("users").findOne({ username: username.trim().toLowerCase() });
    if (!u) throw new Error(`${label} "${username}" tidak ditemukan`);
    if (u.isActive === false || u.role !== "ADMIN_SPECIALIST" || !(u.specialistCategories ?? []).includes(group)) {
        throw new Error(`${label} "${username}" harus Admin Specialist aktif untuk grup ${group}`);
    }
    return String(u._id);
}

async function main() {
    const { MongoClient } = await import("mongodb");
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
        const utama = await findPic(db, utamaName, group, "PIC utama");
        const backup = backupName ? await findPic(db, backupName, group, "PIC backup") : null;
        if (backup && backup === utama) throw new Error("PIC utama dan backup tidak boleh orang yang sama");

        const res = await db.collection("category_mappings").updateMany(
            { group },
            { $set: { picUtamaId: utama, picBackupId: backup, updatedAt: new Date() } },
        );
        console.log(`Grup ${group}: ${res.modifiedCount} dari ${res.matchedCount} pemetaan diperbarui`);
    } finally {
        await client.close();
    }
}

main().catch((e) => {
    console.error(e.message);
    process.exit(1);
});