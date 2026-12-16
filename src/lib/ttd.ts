/**
 * Aturan murni Manajemen TTD: tanda tangan per pengguna per perusahaan penerbit surat.
 * Dipakai route API dan halaman supaya validasinya sama.
 */
import { QUOTATION_COMPANIES } from "@/lib/quotation";

export const TTD_COLLECTION = "ttd_signatures";
export const MAX_TTD_BYTES = 2 * 1024 * 1024;

export type TtdUserRef = { _id: string; name: string };

export type TtdFields = { userId: string; perusahaan: string };

export type TtdDoc = TtdFields & {
  fotoKey: string;
  contentType: string;
  created_at: Date;
  created_by: TtdUserRef;
  updated_at: Date;
  updated_by: TtdUserRef;
};

export type SignatureImageType = { contentType: "image/png" | "image/jpeg" | "image/webp"; extension: "png" | "jpg" | "webp" };

/** Jenis gambar dari byte awal file; PNG diterima karena tanda tangan biasanya berlatar transparan. */
export function detectSignatureImage(bytes: Uint8Array): SignatureImageType | null {
  const ascii = (from: number, to: number) => String.fromCharCode(...bytes.subarray(from, to));
  if (bytes.length > 8 && bytes[0] === 0x89 && ascii(1, 4) === "PNG" && bytes[4] === 0x0d && bytes[5] === 0x0a) {
    return { contentType: "image/png", extension: "png" };
  }
  if (bytes.length > 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return { contentType: "image/jpeg", extension: "jpg" };
  }
  if (bytes.length > 12 && ascii(0, 4) === "RIFF" && ascii(8, 12) === "WEBP") {
    return { contentType: "image/webp", extension: "webp" };
  }
  return null;
}

export function normalizeTtdInput(input: { userId?: unknown; perusahaan?: unknown }): { fields: TtdFields; errors: string[] } {
  const userId = String(input.userId ?? "").trim();
  const perusahaan = String(input.perusahaan ?? "").trim();
  const errors: string[] = [];
  if (!/^[0-9a-f]{24}$/i.test(userId)) errors.push("User wajib dipilih");
  if (!QUOTATION_COMPANIES.some((c) => c.key === perusahaan)) errors.push("Perusahaan wajib dipilih");
  return { fields: { userId, perusahaan }, errors };
}

export function ttdCompanyName(key: string): string {
  return QUOTATION_COMPANIES.find((c) => c.key === key)?.name ?? key;
}
