/**
 * Jendela nomor halaman untuk paginasi datatable.
 * Contoh: (7, 20, 5) -> [5,6,7,8,9]; (1, 3, 5) -> [1,2,3].
 */
export function getPageWindow(
  current: number,
  totalPages: number,
  size = 5,
): number[] {
  const total = Math.max(1, Math.floor(totalPages) || 1);
  const win = Math.max(1, Math.floor(size) || 1);
  if (total <= win) return Array.from({ length: total }, (_, i) => i + 1);

  const half = Math.floor(win / 2);
  let start = Math.max(1, Math.floor(current) - half);
  if (start + win - 1 > total) start = total - win + 1;
  return Array.from({ length: win }, (_, i) => start + i);
}

/** Rentang baris yang sedang tampil: 0-0 saat kosong. */
export function pageRange(page: number, pageSize: number, total: number) {
  if (total <= 0) return { from: 0, to: 0 };
  const from = (Math.max(1, page) - 1) * pageSize + 1;
  return { from, to: Math.min(from + pageSize - 1, total) };
}

export type PageItem = number | "gap";

/**
 * Nomor halaman untuk pagination: selalu halaman pertama & terakhir, halaman aktif ± 1,
 * dan "gap" (…) untuk sisanya. Contoh 10 halaman: 1 2 … 10 · 1 … 5 6 7 … 10 · 1 … 9 10.
 */
export function pageItems(page: number, totalPages: number): PageItem[] {
  const wanted = new Set([1, totalPages, page - 1, page, page + 1].filter((n) => n >= 1 && n <= totalPages));
  const sorted = [...wanted].sort((a, b) => a - b);
  const items: PageItem[] = [];
  sorted.forEach((n, i) => {
    const prev = sorted[i - 1];
    if (prev !== undefined && n - prev === 2) items.push(prev + 1);
    else if (prev !== undefined && n - prev > 2) items.push("gap");
    items.push(n);
  });
  return items;
}
