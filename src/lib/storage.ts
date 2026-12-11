import { createHmac, timingSafeEqual } from "crypto";
import { mkdir, rm, writeFile } from "fs/promises";
import path from "path";
import { DeleteObjectCommand, GetObjectCommand, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { getSignedUrl as presign } from "@aws-sdk/s3-request-presigner";

export type Storage = {
  put(key: string, buffer: Buffer, contentType: string): Promise<void>;
  /** URL sementara untuk membaca object; sama untuk key yang sama selama masih berlaku. */
  getSignedUrl(key: string): Promise<{ url: string; expiresAt: number }>;
  delete(key: string): Promise<void>;
};

export const SIGNED_URL_SECONDS = 3600;
/** URL yang sisa umurnya di bawah ini dibuat ulang, supaya tidak mati di tengah pemakaian. */
const RENEW_BEFORE_MS = 5 * 60 * 1000;
const CACHE_CONTROL = "private, max-age=3600";
/** Penyaji file untuk driver local. */
export const LOCAL_FILE_ROUTE = "/api/uploads/e-procurement/local";

function requireEnv(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`${name} belum diisi di environment`);
  return value;
}

function s3Storage(): Storage {
  const bucket = requireEnv("S3_BUCKET");
  const client = new S3Client({
    endpoint: requireEnv("S3_ENDPOINT"),
    region: requireEnv("S3_REGION"),
    forcePathStyle: process.env.S3_FORCE_PATH_STYLE !== "false",
    credentials: {
      accessKeyId: requireEnv("S3_ACCESS_KEY_ID"),
      secretAccessKey: requireEnv("S3_SECRET_ACCESS_KEY"),
    },
    // Backblaze B2 menolak header checksum yang dikirim SDK secara bawaan.
    requestChecksumCalculation: "WHEN_REQUIRED",
    responseChecksumValidation: "WHEN_REQUIRED",
  });

  return {
    async put(key, buffer, contentType) {
      await client.send(
        new PutObjectCommand({
          Bucket: bucket,
          Key: key,
          Body: buffer,
          ContentType: contentType,
          CacheControl: CACHE_CONTROL,
        }),
      );
    },
    async getSignedUrl(key) {
      const expiresAt = Date.now() + SIGNED_URL_SECONDS * 1000;
      const url = await presign(client, new GetObjectCommand({ Bucket: bucket, Key: key }), {
        expiresIn: SIGNED_URL_SECONDS,
      });
      return { url, expiresAt };
    },
    async delete(key) {
      await client.send(new DeleteObjectCommand({ Bucket: bucket, Key: key }));
    },
  };
}

/** Path file untuk driver local; menolak key yang keluar dari folder upload. */
export function localFilePath(key: string): string {
  const root = path.resolve(requireEnv("UPLOAD_DIR"));
  const file = path.resolve(root, key);
  if (!file.startsWith(root + path.sep)) throw new Error("Key tidak valid");
  return file;
}

function localSignature(key: string, expiresAt: number): string {
  return createHmac("sha256", requireEnv("JWT_SECRET"))
    .update(`local-file:${key}:${expiresAt}`)
    .digest("hex");
}

export function verifyLocalSignature(key: string, expiresAt: number, signature: string): boolean {
  const expected = Buffer.from(localSignature(key, expiresAt));
  const given = Buffer.from(signature);
  return (
    expiresAt > Date.now() &&
    given.length === expected.length &&
    timingSafeEqual(given, expected)
  );
}

function localStorage(): Storage {
  return {
    async put(key, buffer) {
      const file = localFilePath(key);
      await mkdir(path.dirname(file), { recursive: true });
      await writeFile(file, buffer);
    },
    async getSignedUrl(key) {
      const expiresAt = Date.now() + SIGNED_URL_SECONDS * 1000;
      const query = new URLSearchParams({
        key,
        exp: String(expiresAt),
        sig: localSignature(key, expiresAt),
      });
      return { url: `${LOCAL_FILE_ROUTE}?${query}`, expiresAt };
    },
    async delete(key) {
      await rm(localFilePath(key), { force: true });
    },
  };
}

/** Cache signed URL di memori, supaya browser bisa memakai ulang gambar yang sudah diunduh. */
function withUrlCache(storage: Storage): Storage {
  const cache = new Map<string, { url: string; expiresAt: number }>();
  return {
    put: (key, buffer, contentType) => storage.put(key, buffer, contentType),
    async getSignedUrl(key) {
      const hit = cache.get(key);
      if (hit && hit.expiresAt - Date.now() > RENEW_BEFORE_MS) return hit;
      if (cache.size >= 2000) cache.clear();
      const fresh = await storage.getSignedUrl(key);
      cache.set(key, fresh);
      return fresh;
    },
    async delete(key) {
      cache.delete(key);
      await storage.delete(key);
    },
  };
}

let instance: Storage | undefined;

/** Storage sesuai STORAGE_DRIVER ("s3" atau "local"). */
export function getStorage(): Storage {
  if (!instance) {
    const driver = requireEnv("STORAGE_DRIVER");
    if (driver !== "s3" && driver !== "local") {
      throw new Error('STORAGE_DRIVER harus "s3" atau "local"');
    }
    instance = withUrlCache(driver === "s3" ? s3Storage() : localStorage());
  }
  return instance;
}
