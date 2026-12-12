/**
 * Tujuan setelah login dari parameter `next`. Hanya path di aplikasi ini yang
 * diterima, supaya tautan login tidak bisa mengarahkan pengguna ke situs lain.
 */
export function safeNextPath(next: string | null | undefined): string | null {
  // Browser membaca "\" sebagai "/" dan membuang tab/baris baru dari URL.
  if (!next || /[\\\u0000-\u001f]/.test(next)) return null;
  return next.startsWith("/") && !next.startsWith("//") && next !== "/" ? next : null;
}
