import type { PriceMode } from "@/lib/sales-proposal";

export const SALES_SEGMENTS = ["B2B", "B2C", "B2G"] as const;
export type SalesSegment = (typeof SALES_SEGMENTS)[number];

/** Role yang dipetakan ke segmen sales. */
export const SEGMENT_MAPPED_ROLES = ["SALES", "LEADER_SALES"] as const;

/** Nilai di luar B2B/B2C/B2G (termasuk kosong) dianggap belum dipetakan. */
export function parseSalesSegment(value: unknown): SalesSegment | null {
  const text = String(value ?? "").trim().toUpperCase();
  return (SALES_SEGMENTS as readonly string[]).includes(text) ? (text as SalesSegment) : null;
}

/** Harga katalog yang dipakai sales menurut segmennya. */
export function priceModeForSalesSegment(segment: SalesSegment): PriceMode {
  return segment === "B2B" ? "partner" : segment === "B2C" ? "b2c" : "srp";
}

const PRICE_LABELS: Record<SalesSegment, string> = {
  B2B: "Harga Partner",
  B2C: "Harga Retail",
  B2G: "Harga Tayang",
};

export const priceLabelForSalesSegment = (segment: SalesSegment): string => PRICE_LABELS[segment];

/** Hanya Leader Sales yang boleh merangkap beberapa segmen. */
export const allowsMultiSegment = (role: string): boolean => role === "LEADER_SALES";

/** Field `roleSegmen` berupa teks (Sales) atau daftar (Leader Sales); hasilnya urut dan tanpa duplikat. */
export function parseSalesSegments(value: unknown): SalesSegment[] {
  const found = new Set((Array.isArray(value) ? value : [value]).map(parseSalesSegment));
  return SALES_SEGMENTS.filter((s) => found.has(s));
}

/**
 * Segmen yang berlaku untuk satu usulan. Satu segmen selalu dipakai; bila lebih dari satu,
 * mengikuti segmen usulan (mis. "B2G-R1" -> B2G), atau null bila tidak termasuk.
 */
export function activeSalesSegment(segments: readonly SalesSegment[], proposalSegment: string): SalesSegment | null {
  if (segments.length === 1) return segments[0];
  return segments.find((s) => proposalSegment.startsWith(s)) ?? null;
}

/** Segmen request dari KLPD yang dipilih: Swasta B2B/B2C mengikuti jenisnya, KLPD pemerintah = B2G; kosong bila belum jelas. */
export function segmentForKlpd(klpd: string): SalesSegment | null {
  if (!klpd.trim()) return null;
  if (!/\bswasta\b/i.test(klpd)) return "B2G";
  const kind = /\bb2([bc])\b/i.exec(klpd)?.[1]?.toUpperCase();
  return kind ? (`B2${kind}` as SalesSegment) : null;
}
