import type { ComponentProps } from "react";

import { cn } from "@/lib/utils";

/** Kartu konten baku: sudut 8px, border tipis, bayangan halus. */
export function ContentCard({ className, ...props }: ComponentProps<"section">) {
  return (
    <section
      className={cn("overflow-hidden rounded-lg border border-border bg-card shadow-xs", className)}
      {...props}
    />
  );
}

/** Baris toolbar di atas tabel: pencarian, filter, dan jumlah data. */
export function CardToolbar({ className, ...props }: ComponentProps<"div">) {
  return (
    <div
      className={cn("flex flex-wrap items-center gap-3 border-b border-border p-4", className)}
      {...props}
    />
  );
}
