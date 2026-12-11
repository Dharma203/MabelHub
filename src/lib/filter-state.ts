/** Nilai filter datagrid: teks/pilihan tunggal (string) atau multi-pilih (string[]). */
export type FilterValues = Record<string, string | string[]>;

/** Jumlah filter terisi; tiap nilai multi-pilih dihitung satu. */
export function countActiveFilters(filters: FilterValues): number {
  return Object.values(filters).reduce<number>(
    (total, value) => total + (Array.isArray(value) ? value.length : value ? 1 : 0),
    0,
  );
}

export function sameFilters(a: FilterValues, b: FilterValues): boolean {
  return Object.keys(a).every((key) => JSON.stringify(a[key]) === JSON.stringify(b[key]));
}

/** Tulis filter terisi ke query string; multi-pilih digabung dengan koma. */
export function appendFilterParams(params: URLSearchParams, filters: FilterValues): URLSearchParams {
  for (const [key, value] of Object.entries(filters)) {
    const text = Array.isArray(value) ? value.join(",") : value;
    if (text) params.set(key, text);
  }
  return params;
}
