import type { Role } from "@/lib/roles";

/** Hanya role ini yang boleh mengisi Harga B2C di katalog produk. */
export const B2C_ROLES: readonly Role[] = ["SUPERADMIN", "LEADER_PROJECT", "ADMIN_PROCUREMENT"];

export const MAX_B2C_PRICE = 1_000_000_000_000;

export type B2cPriceResult = { ok: true; value: number | null } | { ok: false; error: string };

/** Harga B2C: bilangan bulat rupiah >= 0; kosong/null menghapus harga (null). */
export function parseB2cPrice(input: unknown): B2cPriceResult {
  if (input === null || input === undefined || input === "") return { ok: true, value: null };
  const value = typeof input === "number" ? input : Number(String(input).replace(/\./g, "").trim());
  if (!Number.isFinite(value) || !Number.isInteger(value)) return { ok: false, error: "Harga B2C harus berupa angka rupiah bulat." };
  if (value < 0) return { ok: false, error: "Harga B2C tidak boleh negatif." };
  if (value > MAX_B2C_PRICE) return { ok: false, error: "Harga B2C terlalu besar." };
  return { ok: true, value: value === 0 ? null : value };
}
