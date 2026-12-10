import { clsx, type ClassValue } from "clsx"
import { twMerge } from "tailwind-merge"

/**
 * `cn` untuk komponen shadcn/ui: tailwind-merge wajib di sini karena className
 * pemanggil harus menang atas kelas bawaan komponen. `src/lib/cn.ts` sengaja
 * dibiarkan apa adanya untuk kode lama yang hanya menggabungkan kelas.
 */
export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}
