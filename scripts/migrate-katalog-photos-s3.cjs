/* eslint-disable @typescript-eslint/no-require-imports -- skrip CommonJS yang dijalankan manual */
/**
 * Pindahkan foto katalog_produk lama (Base64 atau file di public/uploads) ke storage (S3).
 * Dokumen diperbarui: fotoUtama/fotoLainnya jadi URL penyaji, dan fotoKeys diisi.
 * Tautan luar (http/https) dibiarkan. Aman dijalankan ulang: foto yang sudah di storage dilewati.
 *
 *   node scripts/migrate-katalog-photos-s3.cjs           # dry-run, tidak menulis apa pun
 *   node scripts/migrate-katalog-photos-s3.cjs --apply   # unggah dan perbarui dokumen
 *
 * Perlu MONGODB_URI, MONGODB_DB, STORAGE_DRIVER (+ S3_* atau UPLOAD_DIR) dari .env.local.
 */
const fs = require("fs");
const path = require("path");
const { randomUUID } = require("crypto");

for (const line of fs.readFileSync(path.join(__dirname, "..", ".env.local"), "utf8").split(/\r?\n/)) {
  const m = /^([A-Z0-9_]+)=(.*)$/.exec(line);
  if (m) process.env[m[1]] ??= m[2].replace(/^["']|["']$/g, "");
}

const { MongoClient } = require("mongodb");
const sharp = require("sharp");

const APPLY = process.argv.includes("--apply");
const PHOTO_PATH = "/api/katalog-produk/photo";
const LOCAL_DIRS = [
  ["/api/uploads/e-procurement/", path.join(__dirname, "..", "public", "uploads", "e-procurement")],
  ["/uploads/e-procurement/", path.join(__dirname, "..", "public", "uploads", "e-procurement")],
];

const photoUrl = (key) => `${PHOTO_PATH}?${new URLSearchParams({ key, size: "full" })}`;

function requireEnv(name) {
  const v = (process.env[name] || "").trim();
  if (!v) throw new Error(`${name} belum diisi di .env.local`);
  return v;
}

function makeStorage() {
  const driver = requireEnv("STORAGE_DRIVER");
  if (driver === "local") {
    const root = path.resolve(requireEnv("UPLOAD_DIR"));
    return async (key, buffer) => {
      const file = path.resolve(root, key);
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, buffer);
    };
  }
  const { S3Client, PutObjectCommand } = require("@aws-sdk/client-s3");
  const bucket = requireEnv("S3_BUCKET");
  const client = new S3Client({
    endpoint: requireEnv("S3_ENDPOINT"),
    region: requireEnv("S3_REGION"),
    forcePathStyle: process.env.S3_FORCE_PATH_STYLE !== "false",
    credentials: { accessKeyId: requireEnv("S3_ACCESS_KEY_ID"), secretAccessKey: requireEnv("S3_SECRET_ACCESS_KEY") },
    requestChecksumCalculation: "WHEN_REQUIRED",
    responseChecksumValidation: "WHEN_REQUIRED",
  });
  return (key, buffer, contentType) =>
    client.send(new PutObjectCommand({ Bucket: bucket, Key: key, Body: buffer, ContentType: contentType, CacheControl: "private, max-age=3600" }));
}

/** Byte gambar dari nilai foto lama; null bila bukan sumber yang bisa dipindah. */
function readLegacy(value) {
  const data = /^data:image\/(?:jpeg|png|webp);base64,([A-Za-z0-9+/]+={0,2})$/.exec(value);
  if (data) return { buffer: Buffer.from(data[1], "base64"), source: "base64" };
  for (const [prefix, dir] of LOCAL_DIRS) {
    if (!value.startsWith(prefix)) continue;
    const file = path.resolve(dir, value.slice(prefix.length));
    if (!file.startsWith(path.resolve(dir) + path.sep) || !fs.existsSync(file)) return { missing: file };
    return { buffer: fs.readFileSync(file), source: "file" };
  }
  return null;
}

async function convert(buffer) {
  const base = sharp(buffer).rotate();
  const foto = await base.clone().resize(1600, 1600, { fit: "inside", withoutEnlargement: true }).webp({ quality: 80 }).toBuffer();
  const thumb = await base.clone().resize(300, 300, { fit: "inside", withoutEnlargement: true }).webp({ quality: 75 }).toBuffer();
  return { foto, thumb };
}

async function main() {
  const put = APPLY ? makeStorage() : null;
  const client = new MongoClient(requireEnv("MONGODB_URI"));
  await client.connect();
  const col = client.db(requireEnv("MONGODB_DB")).collection("katalog_produk");

  const stats = { dokumen: 0, dipindah: 0, dilewati: 0, tautanLuar: 0, hilang: 0, gagal: 0 };
  const now = new Date();
  const month = String(now.getMonth() + 1).padStart(2, "0");

  for await (const doc of col.find({}, { projection: { namaProduk: 1, fotoUtama: 1, fotoLainnya: 1, fotoKeys: 1 } })) {
    const originals = [doc.fotoUtama, ...(doc.fotoLainnya || [])].filter((v) => typeof v === "string" && v);
    const fotoKeys = [...(doc.fotoKeys || [])];
    const urls = [];
    let changed = false;
    stats.dokumen++;

    for (const value of originals) {
      if (value.startsWith(`${PHOTO_PATH}?`)) {
        urls.push(value);
        stats.dilewati++;
        continue;
      }
      const legacy = readLegacy(value);
      if (!legacy) {
        urls.push(value);
        stats.tautanLuar++;
        continue;
      }
      if (legacy.missing) {
        console.warn(`  [HILANG] ${doc.namaProduk}: ${legacy.missing}`);
        urls.push(value);
        stats.hilang++;
        continue;
      }
      try {
        const { foto, thumb } = await convert(legacy.buffer);
        const base = `e-procurement/${now.getFullYear()}/${month}/${randomUUID()}`;
        const keys = { fotoKey: `${base}.webp`, thumbKey: `${base}_thumb.webp` };
        if (APPLY) {
          await put(keys.fotoKey, foto, "image/webp");
          await put(keys.thumbKey, thumb, "image/webp");
        }
        fotoKeys.push(keys);
        urls.push(photoUrl(keys.fotoKey));
        changed = true;
        stats.dipindah++;
        console.log(`  ${APPLY ? "[PINDAH]" : "[AKAN PINDAH]"} ${doc.namaProduk} (${legacy.source}, ${Math.round(legacy.buffer.length / 1024)} KB -> ${Math.round(foto.length / 1024)} KB)`);
      } catch (error) {
        console.error(`  [GAGAL] ${doc.namaProduk}: ${error.message}`);
        urls.push(value);
        stats.gagal++;
      }
    }

    if (changed && APPLY) {
      await col.updateOne({ _id: doc._id }, { $set: { fotoUtama: urls[0] ?? "", fotoLainnya: urls.slice(1), fotoKeys } });
    }
  }

  console.log(`\n${APPLY ? "Selesai" : "Dry-run"}:`, stats);
  if (!APPLY) console.log("Jalankan dengan --apply untuk memindahkan foto.");
  await client.close();
}

main().catch((error) => {
  console.error(error.message);
  process.exit(1);
});
