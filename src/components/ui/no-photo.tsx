import { ImageOff } from "lucide-react";

/** Pengganti gambar produk yang belum punya foto. */
export function NoPhoto({ size = 40 }: { size?: number }) {
  return <ImageOff size={size} strokeWidth={1.5} role="img" aria-label="Tanpa foto" />;
}
