import { abbreviateEntity, codeOf } from "@/lib/sales-proposal";

/** `001-BEF-18122026-UNTE`: no urut, kode sales, tanggal (WIB), singkatan customer. */
export function formatRequestId(input: {
  seq: number;
  sales: { fullName: string; salesCode?: string };
  date: Date;
  pemohon: string;
}): string {
  const date = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Jakarta", day: "2-digit", month: "2-digit", year: "numeric" })
    .format(input.date)
    .replaceAll("/", "");
  return [
    String(input.seq).padStart(3, "0"),
    codeOf(input.sales.salesCode, input.sales.fullName),
    date,
    abbreviateEntity(input.pemohon) || "NA",
  ].join("-");
}
