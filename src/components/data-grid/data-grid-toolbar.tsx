"use client";

import { useId, useRef, useState, type ReactNode } from "react";
import { Search, SlidersHorizontal, X } from "lucide-react";

import { CardToolbar } from "@/components/metronic/content-card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

type DataGridToolbarProps = {
  search: string;
  onSearchChange: (value: string) => void;
  searchPlaceholder: string;
  searchLabel: string;
  onApply: () => void;
  onReset: () => void;
  activeCount: number;
  dirty: boolean;
  /** Isi panel filter, mis. MultiFilterField dan DateRangeFilterField. */
  children: ReactNode;
};

/** Pencarian + tombol Filter/Terapkan/Hapus, dengan panel filter yang bisa dibuka-tutup. */
export function DataGridToolbar({
  search,
  onSearchChange,
  searchPlaceholder,
  searchLabel,
  onApply,
  onReset,
  activeCount,
  dirty,
  children,
}: DataGridToolbarProps) {
  const [open, setOpen] = useState(false);
  const panelId = useId();
  const searchRef = useRef<HTMLInputElement>(null);

  return (
    <>
      <CardToolbar className="gap-2 p-3">
        <div className="relative min-w-0 flex-1 sm:max-w-md">
          <Search
            className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-slate-400"
            aria-hidden
          />
          <Input
            ref={searchRef}
            type="search"
            value={search}
            onChange={(e) => onSearchChange(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") onApply();
            }}
            placeholder={searchPlaceholder}
            aria-label={searchLabel}
            className="border-slate-200 bg-slate-50/70 pl-9 text-xs text-slate-800 placeholder:text-slate-500 focus-visible:bg-white sm:text-sm"
          />
          {search ? (
            <button
              type="button"
              onClick={() => {
                onSearchChange("");
                searchRef.current?.focus();
              }}
              aria-label="Hapus pencarian"
              className="absolute top-1/2 right-2 -translate-y-1/2 cursor-pointer rounded-md p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600 focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none"
            >
              <X className="size-3.5" aria-hidden />
            </button>
          ) : null}
        </div>

        <Button
          type="button"
          variant="outline"
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
          aria-controls={panelId}
          className={cn(
            "border-slate-200 text-xs font-bold text-slate-700",
            (open || activeCount > 0) && "border-primary/30 bg-primary/5 text-primary hover:bg-primary/10",
          )}
        >
          <SlidersHorizontal className="size-3.5" aria-hidden />
          Filter
          {activeCount ? (
            <span className="ml-0.5 inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-primary px-1 text-[10px] font-bold text-primary-foreground tabular-nums">
              {activeCount}
            </span>
          ) : null}
        </Button>

        <Button type="button" onClick={onApply} disabled={!dirty} className="px-4 text-xs font-bold">
          Terapkan
        </Button>

        {activeCount ? (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={onReset}
            className="text-xs font-semibold text-slate-500 hover:text-slate-800"
          >
            <X className="size-3.5" aria-hidden />
            Hapus filter
          </Button>
        ) : null}
      </CardToolbar>

      {open ? (
        <div
          id={panelId}
          className="relative z-20 grid gap-2 border-b border-slate-100 bg-slate-50/60 p-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6"
        >
          {children}
        </div>
      ) : null}
    </>
  );
}
