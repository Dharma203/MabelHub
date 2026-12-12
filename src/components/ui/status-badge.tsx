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
 * Badge status baku untuk tabel dan halaman detail: bentuk dan ukuran sama
 * dengan badge Tipe di /approval-eprocurement (light, sm). Warna tetap datang dari pemanggil supaya
 * aturan status (Masuk/Drafting/Hold/Done/Cancel) tinggal di satu modul.
 */
export function StatusBadge({ tone, children, className }: StatusBadgeProps) {
  return (
    <Badge variant="secondary" appearance="light" size="sm" className={cn(tone, "border-transparent", className)}>
      {children}
    </Badge>
  );
}
