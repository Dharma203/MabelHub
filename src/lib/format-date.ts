/**
 * Format tanggal untuk tampilan. Zona bisnis tetap Asia/Jakarta agar tanggal
 * tidak bergeser di klien yang berada di zona lain.
 */
const DATE_OPTS: Intl.DateTimeFormatOptions = {
  timeZone: "Asia/Jakarta",
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
};

function toDate(value: string | Date | null | undefined): Date | null {
  if (!value) return null;
  const d = value instanceof Date ? value : new Date(value);
  return Number.isNaN(d.getTime()) ? null : d;
}

/** "08-12-2026"; "-" bila kosong/tidak valid. */
export function fmtDate(value: string | Date | null | undefined): string {
  const d = toDate(value);
  if (!d) return "-";
  const [day, month, year] = new Intl.DateTimeFormat("en-GB", DATE_OPTS)
    .format(d)
    .split("/");
  return `${day}-${month}-${year}`;
}

/** "08-12-2026 14:05:09"; "-" bila kosong/tidak valid. */
export function fmtDateTime(value: string | Date | null | undefined): string {
  const d = toDate(value);
  if (!d) return "-";
  const time = new Intl.DateTimeFormat("en-GB", {
    timeZone: DATE_OPTS.timeZone,
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  }).format(d);
  return `${fmtDate(d)} ${time}`;
}
