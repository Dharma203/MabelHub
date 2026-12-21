import type { ComponentProps } from "react";

import { useThousandsCaret } from "@/hooks/use-thousands-caret";

/** Input angka berpemisah ribuan (1.500.000); nilai "" berarti kosong, dan caret tetap saat mengedit dari tengah. */
export function ThousandsInput({
  value,
  onValueChange,
  ...props
}: Omit<ComponentProps<"input">, "value" | "onChange" | "inputMode"> & {
  value: number | "";
  onValueChange: (value: number | "") => void;
}) {
  const display = value === "" ? "" : value.toLocaleString("id-ID");
  const caret = useThousandsCaret<HTMLInputElement>(display, onValueChange);
  return <input {...props} ref={caret.ref} inputMode="numeric" value={display} onChange={caret.onChange} />;
}
