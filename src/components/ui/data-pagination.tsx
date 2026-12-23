"use client";

import type { ReactNode } from "react";

import {
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  Loader2,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { cn } from "@/lib/utils";
import { pageItems, pageRange } from "@/lib/pagination";

const DEFAULT_PAGE_SIZES = [10, 25, 50, 100] as const;

type DataPaginationProps = {
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
  pageSizes?: readonly number[];
  onPageChange: (page: number) => void;
  onPageSizeChange: (pageSize: number) => void;
  /** Tampilkan indikator "memuat" saat data sedang disegarkan. */
  busy?: boolean;
  className?: string;
};

/**
 * Footer datatable baku: pemilih jumlah baris, rentang yang tampil, dan
 * navigasi halaman. Satu implementasi untuk semua tabel agar hitungan
 * `from`/`to` dan jendela nomor halaman tidak berbeda antar halaman.
 */
export function DataPagination({
  page,
  pageSize,
  total,
  totalPages,
  pageSizes = DEFAULT_PAGE_SIZES,
  onPageChange,
  onPageSizeChange,
  busy = false,
  className,
}: DataPaginationProps) {
  const { from, to } = pageRange(page, pageSize, total);
  const items = pageItems(page, totalPages);

  return (
    <div
      className={cn(
        "flex flex-col gap-3 border-t border-slate-100 bg-slate-50/50 px-4 py-3 sm:flex-row sm:items-center sm:justify-between",
        className,
      )}
    >
      <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-slate-500">
        <span>Tampilkan</span>
        <Select value={String(pageSize)} onValueChange={(v) => onPageSizeChange(Number(v))}>
          <SelectTrigger
            aria-label="Baris per halaman"
            className="h-8 w-[68px] rounded-md border-slate-200 bg-white text-xs font-semibold text-slate-700"
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {pageSizes.map((size) => (
              <SelectItem key={size} value={String(size)}>
                {size}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <span className="tabular-nums">
          {total === 0 ? "Tidak ada baris" : `Menampilkan ${from}–${to} dari ${total}`}
        </span>
        {busy ? (
          <span className="inline-flex items-center gap-1 text-slate-400" role="status">
            <Loader2 className="h-3 w-3 animate-spin" aria-hidden />
            memuat
          </span>
        ) : null}
      </div>

      <nav className="flex items-center gap-1" aria-label="Navigasi halaman">
        <PageButton
          label="Halaman pertama"
          disabled={page <= 1}
          onClick={() => onPageChange(1)}
        >
          <ChevronsLeft className="h-4 w-4" aria-hidden />
        </PageButton>
        <PageButton
          label="Halaman sebelumnya"
          disabled={page <= 1}
          onClick={() => onPageChange(Math.max(1, page - 1))}
        >
          <ChevronLeft className="h-4 w-4" aria-hidden />
        </PageButton>

        {items.map((value, i) =>
          value === "gap" ? (
            <span key={`gap-${i}`} className="min-w-6 text-center text-xs text-slate-400" aria-hidden>…</span>
          ) : (
            <Button
              key={value}
              type="button"
              size="sm"
              variant={value === page ? "primary" : "outline"}
              onClick={() => onPageChange(value)}
              aria-label={`Halaman ${value}`}
              aria-current={value === page ? "page" : undefined}
              className="h-8 min-w-8 rounded-md px-2 text-xs font-bold tabular-nums"
            >
              {value}
            </Button>
          ),
        )}

        <PageButton
          label="Halaman berikutnya"
          disabled={page >= totalPages}
          onClick={() => onPageChange(Math.min(totalPages, page + 1))}
        >
          <ChevronRight className="h-4 w-4" aria-hidden />
        </PageButton>
        <PageButton
          label="Halaman terakhir"
          disabled={page >= totalPages}
          onClick={() => onPageChange(totalPages)}
        >
          <ChevronsRight className="h-4 w-4" aria-hidden />
        </PageButton>
      </nav>
    </div>
  );
}

function PageButton({
  label,
  disabled,
  onClick,
  children,
}: {
  label: string;
  disabled: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <Button
      type="button"
      variant="outline"
      size="icon"
      onClick={onClick}
      disabled={disabled}
      aria-label={label}
      title={label}
      className="rounded-md border-slate-200 bg-white text-slate-600 hover:bg-slate-100"
    >
      {children}
    </Button>
  );
}
