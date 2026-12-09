"use client";

import { ArrowDown, ArrowUp, ArrowUpDown } from "lucide-react";

import { TableHead } from "@/components/ui/table";
import { cn } from "@/lib/utils";

export type SortDir = "asc" | "desc";

type SortableHeadProps<Key extends string> = {
  label: string;
  sortKey: Key;
  sort: { key: Key; dir: SortDir };
  onSort: (key: Key) => void;
  /** Angka rata kanan; ikon sort pindah ke kiri label agar tepi kanan sejajar. */
  align?: "left" | "right";
  className?: string;
};

/**
 * Header kolom tabel yang bisa diurutkan: satu perilaku klik, satu penanda
 * `aria-sort`, ikon dari lucide. Dipakai semua datatable agar tidak ada
 * salinan logika sort per halaman.
 */
export function SortableHead<Key extends string>({
  label,
  sortKey,
  sort,
  onSort,
  align = "left",
  className,
}: SortableHeadProps<Key>) {
  const active = sort.key === sortKey;
  const Icon = !active ? ArrowUpDown : sort.dir === "asc" ? ArrowUp : ArrowDown;

  return (
    <TableHead
      scope="col"
      aria-sort={active ? (sort.dir === "asc" ? "ascending" : "descending") : "none"}
      className={cn(
        "h-auto px-3 py-2.5 text-[11px] font-bold tracking-wider whitespace-nowrap text-slate-500 uppercase",
        className,
      )}
    >
      <button
        type="button"
        onClick={() => onSort(sortKey)}
        title={`Urutkan menurut ${label}`}
        className={cn(
          "inline-flex w-full items-center gap-1 rounded-sm text-left text-[11px] font-bold tracking-wider uppercase transition-colors hover:text-slate-800 focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none",
          align === "right" && "justify-end",
          active ? "text-slate-900" : "text-slate-500",
        )}
      >
        {align === "right" ? (
          <>
            <Icon
              className={cn("h-3 w-3 shrink-0", active ? "text-indigo-600" : "text-slate-300")}
              aria-hidden
            />
            {label}
          </>
        ) : (
          <>
            {label}
            <Icon
              className={cn("h-3 w-3 shrink-0", active ? "text-indigo-600" : "text-slate-300")}
              aria-hidden
            />
          </>
        )}
      </button>
    </TableHead>
  );
}
