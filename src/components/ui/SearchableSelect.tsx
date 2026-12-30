"use client";

import React, { useId } from "react";
import Select, { Props as SelectProps } from "react-select";
import CreatableSelect from "react-select/creatable";

export interface SearchableSelectProps extends Omit<
  SelectProps<any, false>,
  "options" | "onChange" | "value"
> {
  options: { value: string; label: string }[];
  value?: string | null;
  onChange?: (val: string) => void;
  placeholder?: string;
  className?: string;
  isClearable?: boolean;
  /** Izinkan mengetik nilai baru yang tidak ada di daftar. */
  allowCreate?: boolean;
}

export default function SearchableSelect({
  options,
  value,
  onChange,
  placeholder = "Pilih...",
  className = "",
  isClearable = false,
  allowCreate = false,
  ...rest
}: SearchableSelectProps) {
  // Finding the object that matches the current string value
  const selectedOption =
    options.find((o) => o.value === value) ||
    (allowCreate && value ? { value, label: value } : null);
  const Component = (allowCreate ? CreatableSelect : Select) as typeof Select;
  const reactId = useId();

  return (
    <Component
      instanceId={rest.instanceId || reactId}
      className={`text-sm ${className}`}
      classNamePrefix="ss"
      options={options}
      value={selectedOption}
      onChange={(selected: any) => {
        if (onChange) {
          onChange(selected ? selected.value : "");
        }
      }}
      placeholder={placeholder}
      isClearable={isClearable}
      isSearchable
      {...(allowCreate
        ? { formatCreateLabel: (input: string) => `Tambah "${input}"` }
        : {})}
      menuPortalTarget={typeof document !== "undefined" ? document.body : null}
      menuPosition="fixed"
      styles={{
        control: (base, state) => ({
          ...base,
          height: "3rem",
          minHeight: "3rem",
          padding: 0,
          borderColor: rest["aria-invalid"] ? "#ef4444" : state.isFocused ? "#bfdbfe" : "#e5e7eb", // red-500 : blue-200 : gray-200
          boxShadow: state.isFocused ? "0 0 0 2px #bfdbfe" : "none", // ring-2 ring-blue-200
          backgroundColor: state.isDisabled ? "#f8fafc" : "#fff",
          cursor: "default",
          opacity: state.isDisabled ? 0.75 : 1,
          "&:hover": {
            borderColor: rest["aria-invalid"] ? "#ef4444" : state.isFocused ? "#bfdbfe" : "#d1d5db",
          },
          borderRadius: "0.75rem", // rounded-xl (12px)
        }),
        valueContainer: (base) => ({
          ...base,
          height: "100%",
          padding: "0 1rem", // px-4 (16px) equivalent
        }),
        indicatorsContainer: (base) => ({
          ...base,
          height: "100%",
        }),
        option: (base, state) => ({
          ...base,
          backgroundColor: state.isSelected
            ? "#0ea5e9" // Tailwind sky-500
            : state.isFocused
              ? "#e0f2fe" // Tailwind sky-100
              : "transparent",
          color: state.isSelected ? "white" : "#1f2937", // Tailwind text-neutral-800
          "&:active": {
            backgroundColor: "#0ea5e9", // Tailwind sky-500
            color: "white",
          },
        }),
        menuPortal: (base) => ({
          ...base,
          zIndex: 99999,
        }),
        menu: (base) => ({
          ...base,
          borderRadius: "0.5rem", // Tailwind rounded-lg
          overflow: "hidden",
          zIndex: 99999,
        }),
      }}
      {...rest}
    />
  );
}
