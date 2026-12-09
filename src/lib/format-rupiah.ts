/** Format uang untuk tampilan: `Rp 10.000.000`; kosong/tidak valid -> "-". */
export function formatRupiah(value: number | string | null | undefined): string {
  const n = Number(value);
  if (value === "" || value === null || value === undefined) return "-";
  if (!Number.isFinite(n)) return "-";
  return `Rp ${n.toLocaleString("id-ID")}`;
}

/** Isi input angka dengan pemisah ribuan, tanpa awalan Rp. */
export function formatRibuan(value: number | string | null | undefined): string {
  const n = Number(value);
  if (value === "" || value === null || value === undefined) return "";
  if (!Number.isFinite(n)) return "";
  return n.toLocaleString("id-ID");
}
