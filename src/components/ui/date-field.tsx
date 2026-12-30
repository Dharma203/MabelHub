"use client";

import * as React from "react";
import { CalendarIcon } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { cn } from "@/lib/utils";

type DateFieldProps = {
  /** Tanggal `YYYY-MM-DD`; string kosong berarti belum dipilih. */
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  min?: string;
  max?: string;
  ariaLabel: string;
  className?: string;
  invalid?: boolean;
};

function toDate(value: string): Date | undefined {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return undefined;
  const [year, month, day] = value.split("-").map(Number);
  return new Date(year, month - 1, day);
}

/** Tanggal lokal ke `YYYY-MM-DD` tanpa pergeseran zona waktu. */
function toIso(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function display(value: string): string {
  const date = toDate(value);
  if (!date) return "";
  return date.toLocaleDateString("id-ID", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  });
}

/**
 * Pemilih tanggal shadcn (Popover + Calendar) untuk filter dan form. Nilai
 * yang dikembalikan tetap `YYYY-MM-DD` agar cocok dengan parameter query.
 */
export function DateField({
  value,
  onChange,
  placeholder = "Pilih tanggal",
  min,
  max,
  ariaLabel,
  className,
  invalid,
}: DateFieldProps) {
  const [open, setOpen] = React.useState(false);
  const selected = toDate(value);
  const from = toDate(min ?? "");
  const to = toDate(max ?? "");
  const disabled = [
    ...(from ? [{ before: from }] : []),
    ...(to ? [{ after: to }] : []),
  ];

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="outline"
          aria-label={ariaLabel}
          aria-invalid={invalid}
          className={cn(
            "h-9 w-full justify-start gap-1.5 border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-700",
            !selected && "font-medium text-slate-500",
            className,
          )}
        >
          <CalendarIcon className="h-3.5 w-3.5 shrink-0 text-slate-400" aria-hidden />
          <span className="truncate">{selected ? display(value) : placeholder}</span>
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-auto p-0" align="start">
        <Calendar
          mode="single"
          selected={selected}
          defaultMonth={selected}
          disabled={disabled.length ? disabled : undefined}
          formatters={{
            formatCaption: (date) =>
              date.toLocaleDateString("id-ID", {
                month: "long",
                year: "numeric",
              }),
          }}
          onSelect={(date) => {
            if (!date) return;
            onChange(toIso(date));
            setOpen(false);
          }}
        />
        {selected ? (
          <div className="border-t border-slate-100 p-1.5">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="w-full text-xs font-semibold text-slate-600"
              onClick={() => {
                onChange("");
                setOpen(false);
              }}
            >
              Hapus tanggal
            </Button>
          </div>
        ) : null}
      </PopoverContent>
    </Popover>
  );
}
