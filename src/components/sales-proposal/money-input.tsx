import type { ComponentProps } from "react";

import { Input } from "@/components/ui/input";
import { useThousandsCaret } from "@/hooks/use-thousands-caret";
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
  const display = value === "" || (value === 0 && !showZero) ? "" : formatRibuan(value);
  const caret = useThousandsCaret<HTMLInputElement>(display, onChange);
  return (
    <Input
      {...props}
      ref={caret.ref}
      inputMode="numeric"
      value={display}
      onChange={caret.onChange}
      className={cn("tabular-nums", className)}
    />
  );
}
