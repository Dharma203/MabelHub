/**
 * Parser kolom "Spesifikasi" pada Excel import katalog.
 * Format: satu baris per spesifikasi, "Label: Nilai". Murni (tanpa I/O).
 */
import type { SpecField } from "@/lib/katalog-specs";

export type SpecLine = { label: string; value: string };

const normLabel = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");

/** Pecah teks menjadi pasangan label/nilai. Baris tanpa titik dua dianggap lanjutan baris sebelumnya. */
export function parseSpecText(text: string): SpecLine[] {
  const lines: SpecLine[] = [];
  for (const raw of String(text ?? "").split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    const idx = line.indexOf(":");
    if (idx > 0 && idx <= 100) {
      lines.push({ label: line.slice(0, idx).trim(), value: line.slice(idx + 1).trim() });
    } else if (lines.length > 0) {
      const last = lines[lines.length - 1];
      last.value = last.value ? `${last.value}\n${line}` : line;
    } else {
      lines.push({ label: "Informasi Lainnya", value: line });
    }
  }
  return lines;
}

/** Alias label umum (hasil inaproc/Excel) ke key field registry. */
const LABEL_ALIAS: Record<string, string> = {
  tipe: "tipe",
  tipemodel: "tipe",
  model: "tipe",
  merek: "merek",
  merk: "merek",
  garansi: "garansi",
  kelengkapanproduk: "kelengkapanProduk",
  informasilainnya: "informasiLainnya",
  spesifikasiproduk: "spesifikasiProduk",
  sertifikatalattelekomunikasidanatauperangkattelekomunikasi: "sertifikatTelekomunikasi",
  sertifikattelekomunikasi: "sertifikatTelekomunikasi",
  labelprodukramahlingkunganhidup: "ramahLingkungan",
  ramahlingkungan: "ramahLingkungan",
  strukturharga: "strukturHarga",
};

export type SpecResult = {
  /** key field registry -> nilai (tanpa `merek`, mengikuti form Tambah Produk) */
  detail: Record<string, string>;
  /** label yang tidak cocok dengan field registry */
  unmatched: SpecLine[];
};

/**
 * Cocokkan baris spesifikasi ke field registry (label atau key, tanpa peduli huruf/tanda baca).
 * Label tidak cocok digabung ke `informasiLainnya` supaya tidak hilang.
 */
export function buildSpecDetail(text: string, fields: readonly SpecField[]): SpecResult {
  const byNorm = new Map<string, string>();
  for (const f of fields) {
    byNorm.set(normLabel(f.label), f.key);
    byNorm.set(normLabel(f.key), f.key);
  }
  const allowed = new Set(fields.map((f) => f.key));

  const detail: Record<string, string> = {};
  const unmatched: SpecLine[] = [];
  for (const { label, value } of parseSpecText(text)) {
    if (!value) continue;
    const n = normLabel(label);
    let key: string | undefined = byNorm.get(n) ?? LABEL_ALIAS[n];
    if (key && key !== "merek" && !allowed.has(key) && !(key in LABEL_ALIAS_TARGETS)) key = undefined;
    if (!key) {
      unmatched.push({ label, value });
      continue;
    }
    detail[key] = detail[key] ? `${detail[key]}\n${value}` : value;
  }

  if (unmatched.length > 0) {
    const extra = unmatched.map((u) => `${u.label}: ${u.value}`).join("\n");
    detail.informasiLainnya = detail.informasiLainnya ? `${detail.informasiLainnya}\n${extra}` : extra;
  }
  delete detail.merek;
  return { detail, unmatched };
}

/** Key alias yang selalu boleh dipakai walau tidak ada di field sub kategori (ada di form umum). */
const LABEL_ALIAS_TARGETS: Record<string, true> = {
  garansi: true,
  kelengkapanProduk: true,
  informasiLainnya: true,
  spesifikasiProduk: true,
  sertifikatTelekomunikasi: true,
  ramahLingkungan: true,
  strukturHarga: true,
};
