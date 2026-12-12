import type { ComponentProps } from "react";

import { Input } from "@/components/ui/input";
import { formatRibuan } from "@/lib/format-rupiah";
import { cn } from "@/lib/utils";

/** Input rupiah berpemisah ribuan; nilai "" berarti kosong. */
export function MoneyInput({
  value,
  onChange,
  className,
  ...props
}: Omit<ComponentProps<typeof Input>, "value" | "onChange"> & {
  value: number | "";
  onChange: (value: number | "") => void;
}) {
  return (
    <Input
      {...props}
      inputMode="numeric"
      value={value === "" || value === 0 ? "" : formatRibuan(value)}
      onChange={(e) => {
        const digits = e.target.value.replace(/\D/g, "");
        onChange(digits ? Number(digits) : "");
      }}
      className={cn("tabular-nums", className)}
    />
  );
}
