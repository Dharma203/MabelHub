import { cn } from "@/lib/utils";

/** Teks panjang dipotong dengan "…" setelah `lines` baris; teks lengkap muncul saat di-hover. */
export function ClipText({ children, lines = 2, className }: { children: string | null | undefined; lines?: 1 | 2 | 3; className?: string }) {
  const text = children?.trim() || "-";
  return (
    <span className={cn("clip-text", className)} style={{ WebkitLineClamp: lines }} title={text}>
      {text}
    </span>
  );
}
