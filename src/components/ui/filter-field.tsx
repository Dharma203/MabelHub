import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

type FilterFieldProps = {
  label: string;
  hint?: string;
  className?: string;
  /** Override gaya label; default tetap ukuran label panel filter. */
  labelClassName?: string;
  children: ReactNode;
};

/**
 * Satu bentuk label + kontrol untuk panel filter. Label sengaja bukan elemen
 * `<label>`: mayoritas kontrolnya tombol/kombinasi (bukan input tunggal), jadi
 * penamaan aksesibel diambil dari `aria-label` kontrol masing-masing.
 */
export function FilterField({ label, hint, className, labelClassName, children }: FilterFieldProps) {
  return (
    <div className={cn("min-w-0", className)}>
      <span
        className={cn(
          "mb-1 block text-[10px] font-bold tracking-wider text-slate-500 uppercase",
          labelClassName,
        )}
      >
        {label}
      </span>
      {children}
      {hint ? <span className="mt-1 block text-[10px] text-slate-500">{hint}</span> : null}
    </div>
  );
}
