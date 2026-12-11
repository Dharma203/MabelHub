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
