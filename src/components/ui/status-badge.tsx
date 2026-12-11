import type { ReactNode } from "react";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

type StatusBadgeProps = {
  /** Kelas warna dari `statusTone()`; komponen ini hanya mengurus bentuk. */
  tone: string;
  children: ReactNode;
  className?: string;
};

/**
 * Badge status baku untuk tabel dan halaman detail: bentuk, ukuran, dan titik
 * penanda sama di semua tempat. Warna tetap datang dari pemanggil supaya
 * aturan status (Masuk/Drafting/Hold/Done/Cancel) tinggal di satu modul.
 */
export function StatusBadge({ tone, children, className }: StatusBadgeProps) {
  return (
    <Badge
      variant="outline"
      className={cn(
        "rounded-full border px-2 py-0.5 text-[10px] font-bold",
        tone,
        className,
      )}
    >
      {children}
    </Badge>
  );
}
