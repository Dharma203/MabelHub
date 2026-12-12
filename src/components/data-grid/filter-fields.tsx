"use client";

import { DateField } from "@/components/ui/date-field";
import { FilterField } from "@/components/ui/filter-field";
import MultiSelectFilter from "@/components/ui/MultiSelectFilter";
import { GRID_HEAD_TEXT } from "@/components/ui/resizable-head";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

type Option = { value: string; label: string };

/** Radix Select tidak menerima value kosong, jadi "semua" diberi sentinel. */
const ALL = "all";

export function MultiFilterField({
  label,
  options,
  value,
  onChange,
  searchable,
  disabled,
}: {
  label: string;
  /** String biasa dipakai sebagai value sekaligus label. */
  options: readonly (string | Option)[];
  value: string[];
  onChange: (value: string[]) => void;
  searchable?: boolean;
  disabled?: boolean;
}) {
  return (
    <FilterField label={label} labelClassName={GRID_HEAD_TEXT}>
      <MultiSelectFilter
        label={label}
        options={options.map((o) => (typeof o === "string" ? { value: o, label: o } : o))}
        value={value}
        onChange={onChange}
        searchable={searchable}
        disabled={disabled}
      />
    </FilterField>
  );
}

export function SelectFilterField({
  label,
  allLabel,
  options,
  value,
  onChange,
}: {
  label: string;
  /** Teks pilihan "tanpa filter" (value kosong). */
  allLabel: string;
  options: readonly Option[];
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <FilterField label={label} labelClassName={GRID_HEAD_TEXT}>
      <Select value={value || ALL} onValueChange={(v) => onChange(v === ALL ? "" : v)}>
        <SelectTrigger
          aria-label={`Filter ${label.toLowerCase()}`}
          className="w-full rounded-md border-slate-200 bg-white text-xs font-semibold text-slate-700"
        >
          <SelectValue placeholder={allLabel} />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={ALL}>{allLabel}</SelectItem>
          {options.map((o) => (
            <SelectItem key={o.value} value={o.value}>
              {o.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </FilterField>
  );
}

export function DateRangeFilterField({
  label,
  from,
  to,
  onFromChange,
  onToChange,
}: {
  label: string;
  from: string;
  to: string;
  onFromChange: (value: string) => void;
  onToChange: (value: string) => void;
}) {
  return (
    <FilterField label={label} className="sm:col-span-2" labelClassName={GRID_HEAD_TEXT}>
      <div className="flex items-center gap-1.5">
        <div className="min-w-0 flex-1">
          <DateField value={from} max={to || undefined} onChange={onFromChange} ariaLabel={`${label} dari`} />
        </div>
        <span className="text-xs text-slate-400">–</span>
        <div className="min-w-0 flex-1">
          <DateField value={to} min={from || undefined} onChange={onToChange} ariaLabel={`${label} sampai`} />
        </div>
      </div>
    </FilterField>
  );
}
