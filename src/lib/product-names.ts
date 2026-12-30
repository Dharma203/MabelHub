import type { Db } from "mongodb";

type Named = { namaProduk?: string; merek?: unknown; spesifikasi?: unknown; produkAlternatif?: Named[] };

const text = (v: unknown) => String(v ?? "").trim();
const keyOf = (merek: unknown, spec: unknown) => `${text(merek).toLowerCase()}\n${text(spec)}`;

/**
 * Lengkapi `namaProduk` barang (dan alternatifnya) yang belum menyimpannya, dicocokkan ke katalog lewat
 * merek + spesifikasi. Tidak cocok atau cocok ke lebih dari satu produk = dibiarkan kosong.
 */
export async function withProductNames<T extends Named>(db: Db, items: readonly T[]): Promise<T[]> {
  const all: Named[] = items.flatMap((it) => [it, ...(it.produkAlternatif ?? [])]);
  const brands = [...new Set(all.filter((it) => !it.namaProduk).map((it) => text(it.merek)).filter(Boolean))];
  if (brands.length === 0) return [...items];

  const products = await db
    .collection("katalog_produk")
    .find({ merek: { $in: brands } }, { projection: { _id: 0, namaProduk: 1, merek: 1, spesifikasiProduk: 1 } })
    .toArray();
  const names = new Map<string, Set<string>>();
  for (const p of products) {
    const key = keyOf(p.merek, p.spesifikasiProduk || p.namaProduk);
    names.set(key, (names.get(key) ?? new Set()).add(text(p.namaProduk)));
  }

  const fill = <N extends Named>(it: N): N => {
    const found = names.get(keyOf(it.merek, it.spesifikasi));
    return it.namaProduk || found?.size !== 1 ? it : { ...it, namaProduk: [...found][0] };
  };
  return items.map((it) => ({
    ...fill(it),
    ...(it.produkAlternatif ? { produkAlternatif: it.produkAlternatif.map(fill) } : {}),
  }));
}
