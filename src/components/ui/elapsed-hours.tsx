import { fmtDateTime } from "@/lib/format-date";
import { formatElapsedHours } from "@/lib/e-procurement-status";
import { cn } from "@/lib/utils";

type ElapsedHoursProps = {
  /** Waktu draft pertama kali dibuka; kosong berarti belum pernah. */
  start: string | Date | null | undefined;
  nowMs: number;
  placeholder?: string;
  className?: string;
};

/**
 * Durasi berjalan dalam satuan jam sejak request pertama kali dibuka. Dipakai
 * kolom "Terbuka" di daftar dan angka utama di halaman detail supaya keduanya
 * memakai format yang sama.
 */
export function ElapsedHours({
  start,
  nowMs,
  placeholder = "-",
  className,
}: ElapsedHoursProps) {
  if (!start) {
    return (
      <span className={cn("text-slate-400", className)} title="Belum pernah dibuka">
        {placeholder}
      </span>
    );
  }

  return (
    <span
      className={cn("tabular-nums", className)}
      title={`Dibuka ${fmtDateTime(start)}`}
    >
      {formatElapsedHours(start, nowMs)}
    </span>
  );
}
