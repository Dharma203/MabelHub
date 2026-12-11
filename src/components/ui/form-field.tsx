import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

/**
 * Standar kontrol form halaman admin, diambil dari `/e-procurement`:
 * label hitam semibold, kontrol 3rem, sudut 12px. Input, textarea, dan
 * dropdown wajib setinggi kontrol ini supaya tidak berbeda antar modul.
 */
export const FIELD_CONTROL =
  "h-12 w-full rounded-xl border border-gray-200 bg-white px-4 text-sm text-slate-800 outline-none transition placeholder:text-slate-400 focus-visible:border-blue-300 focus-visible:ring-2 focus-visible:ring-blue-200 disabled:cursor-not-allowed disabled:bg-slate-50 disabled:text-slate-500";

export const ADMIN_BUTTON =
  "h-11 rounded-full px-5 text-sm font-semibold";

type FormFieldProps = {
  label: string;
  required?: boolean;
  hint?: string;
  className?: string;
  children: ReactNode;
};

export function FormField({
  label,
  required = false,
  hint,
  className,
  children,
}: FormFieldProps) {
  return (
    <label className={cn("block", className)}>
      <span className="mb-1.5 block text-sm font-semibold text-slate-900">
        {label}
        {required ? <span className="ml-0.5 text-red-500">*</span> : null}
      </span>
      {children}
      {hint ? (
        <span className="mt-1 block text-xs font-medium text-slate-500">{hint}</span>
      ) : null}
    </label>
  );
}
