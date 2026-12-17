"use client";

import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

export type SelectOption = { value: string; label: string };

/** Di QMS daftar pilihan harus tetap di dalam `.qms` supaya font dan warnanya ikut gaya portal. */
const qmsContainer = () =>
  typeof document === "undefined"
    ? null
    : document.querySelector<HTMLElement>(".qms .legacy-embed") ?? document.querySelector<HTMLElement>(".qms");

/** Dropdown baku halaman usulan. `value` kosong menampilkan placeholder. */
export function SelectField({
  value,
  onChange,
  options,
  placeholder = "-- Pilih --",
  id,
  disabled,
  className,
  "aria-label": ariaLabel,
  "aria-invalid": ariaInvalid,
}: {
  id?: string;
  value: string;
  onChange: (value: string) => void;
  options: readonly SelectOption[];
  placeholder?: string;
  disabled?: boolean;
  className?: string;
  "aria-label"?: string;
  "aria-invalid"?: boolean;
}) {
  return (
    <Select value={value} onValueChange={onChange} disabled={disabled}>
      <SelectTrigger id={id} aria-label={ariaLabel} aria-invalid={ariaInvalid} className={className}>
        <SelectValue placeholder={placeholder} />
      </SelectTrigger>
      {/* Di atas drawer keranjang (z-60). */}
      <SelectContent className="z-[70]" container={qmsContainer()}>
        {options.map((option) => (
          <SelectItem key={option.value} value={option.value}>
            {option.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

/** Daftar teks yang nilai dan labelnya sama. */
export const toOptions = (values: readonly string[]): SelectOption[] =>
  values.map((value) => ({ value, label: value }));
