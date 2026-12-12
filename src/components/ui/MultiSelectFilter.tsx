"use client";

import { useEffect, useRef, useState } from "react";
import { Check, ChevronDown, Search, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

export type MultiSelectOption = { value: string; label: string };

type MultiSelectFilterProps = {
  label: string;
  options: MultiSelectOption[];
  value: string[];
  onChange: (next: string[]) => void;
  searchPlaceholder?: string;
  emptyText?: string;
  /** Satu pilihan saja, untuk isian form: memilih langsung menutup panel. */
  single?: boolean;
  id?: string;
  /** Teks tombol saat belum ada pilihan (mode single). */
  placeholder?: string;
  disabled?: boolean;
  /** Kotak cari selalu tampil; tanpa ini hanya muncul bila pilihan lebih dari 6. */
  searchable?: boolean;
};

/**
 * Filter multi-pilih untuk datatable: tombol menampilkan ringkasan pilihan,
 * panel berisi checkbox. Nilai dikembalikan ke pemanggil, penerapannya
 * ditentukan tombol Apply di luar komponen.
 */
export default function MultiSelectFilter({
  label,
  options,
  value,
  onChange,
  searchPlaceholder = "Cari...",
  emptyText = "Tidak ada pilihan",
  single = false,
  id,
  placeholder = "Pilih...",
  disabled,
  searchable = false,
}: MultiSelectFilterProps) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: MouseEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const selected = new Set(value);
  const q = search.trim().toLowerCase();
  const visible = q
    ? options.filter((o) => o.label.toLowerCase().includes(q))
    : options;
  const summary =
    value.length === 0
      ? single
        ? placeholder
        : `Semua ${label.toLowerCase()}`
      : value.length === 1
        ? options.find((o) => o.value === value[0])?.label ?? value[0]
        : `${value.length} ${label.toLowerCase()}`;

  const toggle = (optionValue: string) => {
    onChange(
      selected.has(optionValue)
        ? value.filter((v) => v !== optionValue)
        : [...value, optionValue],
    );
  };

  const pick = (optionValue: string) => {
    onChange([optionValue]);
    setOpen(false);
    setSearch("");
  };

  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        id={id}
        disabled={disabled}
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-haspopup="true"
        aria-label={single ? `${label}: ${summary}` : `Filter ${label}`}
        className={cn(
          "flex h-9 w-full cursor-pointer items-center justify-between gap-2 rounded-md border px-2.5 text-left transition-colors focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-50",
          single
            ? cn("border-input bg-background px-3 text-sm shadow-xs", !value.length && "text-muted-foreground")
            : value.length
              ? "border-primary/40 bg-primary/5 text-xs font-semibold text-primary"
              : "border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50",
        )}
      >
        <span className="truncate" title={summary}>
          {summary}
        </span>
        <ChevronDown
          className={cn("h-3.5 w-3.5 shrink-0 text-slate-400 transition-transform", open && "rotate-180")}
          aria-hidden
        />
      </button>

      {open ? (
        <div
          className={cn(
            "absolute left-0 top-full z-50 mt-1 rounded-xl border border-slate-200 bg-white p-2 shadow-lg shadow-slate-900/10",
            single ? "w-full min-w-60" : "w-60",
          )}
        >
          {single || searchable || options.length > 6 ? (
            <div className="relative mb-2">
              <Search
                className="pointer-events-none absolute top-1/2 left-2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400"
                aria-hidden
              />
              <Input
                autoFocus
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                onKeyDown={(e) => {
                  if (!single || e.key !== "Enter") return;
                  e.preventDefault();
                  if (visible[0]) pick(visible[0].value);
                }}
                placeholder={searchPlaceholder}
                aria-label={`Cari ${label}`}
                className="h-8 border-slate-200 pl-7 text-xs text-slate-800 placeholder:text-slate-500"
              />
            </div>
          ) : null}

          <div className="max-h-56 space-y-0.5 overflow-y-auto" role="group" aria-label={label}>
            {visible.length === 0 ? (
              <p className="px-2 py-3 text-center text-xs text-slate-500">{emptyText}</p>
            ) : (
              visible.map((option) => {
                const checked = selected.has(option.value);
                if (single) {
                  return (
                    <button
                      key={option.value}
                      type="button"
                      aria-pressed={checked}
                      onClick={() => pick(option.value)}
                      className="flex w-full cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm text-slate-700 hover:bg-slate-50 focus-visible:bg-slate-100 focus-visible:outline-none"
                    >
                      <span className="truncate" title={option.label}>
                        {option.label}
                      </span>
                      {checked ? <Check className="text-primary ml-auto h-3.5 w-3.5 shrink-0" aria-hidden /> : null}
                    </button>
                  );
                }
                return (
                  <label
                    key={option.value}
                    className="flex cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-xs text-slate-700 hover:bg-slate-50"
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggle(option.value)}
                      className="text-primary focus:ring-ring h-3.5 w-3.5 shrink-0 rounded border-slate-300"
                    />
                    <span className="truncate" title={option.label}>
                      {option.label}
                    </span>
                    {checked ? <Check className="text-primary ml-auto h-3 w-3 shrink-0" aria-hidden /> : null}
                  </label>
                );
              })
            )}
          </div>

          {value.length ? (
            <Button type="button" variant="outline" size="xs" onClick={() => onChange([])} className="mt-1 w-full">
              <X aria-hidden />
              Bersihkan {label.toLowerCase()}
            </Button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
