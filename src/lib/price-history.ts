export type PriceHistoryEntry = {
  tanggal: string;
  hargaSebelum: number;
  hargaSesudah: number;
  partnerSebelum: number;
  partnerSesudah: number;
  user: string;
};

type PriceFields = { hargaProduk?: unknown; hargaPartner?: unknown };

const num = (v: unknown) => Number(v) || 0;

/** Entri riwayat bila Harga Tayang atau Harga Partner berubah; null bila harga tetap. */
export function priceChangeEntry(
  before: PriceFields,
  after: PriceFields,
  user: string,
  now: Date,
): PriceHistoryEntry | null {
  const entry = {
    tanggal: now.toISOString(),
    hargaSebelum: num(before.hargaProduk),
    hargaSesudah: num(after.hargaProduk),
    partnerSebelum: num(before.hargaPartner),
    partnerSesudah: num(after.hargaPartner),
    user,
  };
  const same = entry.hargaSebelum === entry.hargaSesudah && entry.partnerSebelum === entry.partnerSesudah;
  return same ? null : entry;
}
