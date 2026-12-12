import type { ComponentProps } from "react";

import { Input } from "@/components/ui/input";
import { formatRibuan } from "@/lib/format-rupiah";
import { cn } from "@/lib/utils";

/** Input angka berpemisah ribuan; nilai "" berarti kosong. 0 ikut kosong kecuali `showZero`. */
export function MoneyInput({
  value,
  onChange,
  className,
  showZero,
  ...props
}: Omit<ComponentProps<typeof Input>, "value" | "onChange"> & {
  value: number | "";
  onChange: (value: number | "") => void;
  showZero?: boolean;
}) {
  return (
    <Input
      {...props}
      inputMode="numeric"
      value={value === "" || (value === 0 && !showZero) ? "" : formatRibuan(value)}
      onChange={(e) => {
        const digits = e.target.value.replace(/\D/g, "");
        onChange(digits ? Number(digits) : "");
      }}
      className={cn("tabular-nums", className)}
    />
  );
}
