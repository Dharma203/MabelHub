import { createHmac, randomUUID, timingSafeEqual } from "crypto";

/** Tautan unduh PDF SPH di email berlaku 30 hari; tanpa login karena penerimanya membukanya dari email. */
export const SPH_LINK_DAYS = 30;
const KEY_PATTERN = /^sph\/\d{4}\/\d{2}\/[0-9a-f-]{36}\.pdf$/;

export function newSphKey(now = new Date()): string {
  const month = String(now.getMonth() + 1).padStart(2, "0");
  return `sph/${now.getFullYear()}/${month}/${randomUUID()}.pdf`;
}

function signature(key: string, expiresAt: number): string {
  const secret = process.env.JWT_SECRET;
  if (!secret) throw new Error("JWT_SECRET belum diisi di environment");
  return createHmac("sha256", secret).update(`sph:${key}:${expiresAt}`).digest("hex");
}

export function sphDownloadUrl(appUrl: string, key: string, fileName: string, now = Date.now()): string {
  const expiresAt = now + SPH_LINK_DAYS * 86_400_000;
  const query = new URLSearchParams({ k: key, e: String(expiresAt), s: signature(key, expiresAt), n: fileName });
  return `${appUrl.replace(/\/+$/, "")}/api/sph-download?${query}`;
}

export function verifySphLink(key: string, expiresAt: number, sig: string): boolean {
  if (!KEY_PATTERN.test(key) || !(expiresAt > Date.now())) return false;
  const expected = Buffer.from(signature(key, expiresAt));
  const given = Buffer.from(sig);
  return given.length === expected.length && timingSafeEqual(given, expected);
}
