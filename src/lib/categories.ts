import type { Db } from "mongodb";
import { SPECIALIST_CATEGORIES } from "./roles";

export const CATEGORY_COLLECTION = "specialist_categories";

/** Semua kunci kategori: bawaan, lalu tambahan dari database. */
export async function categoryKeys(db: Db): Promise<string[]> {
  const custom = await db
    .collection(CATEGORY_COLLECTION)
    .find({}, { projection: { _id: 0, key: 1 } })
    .toArray();
  const extra = custom.map((d) => String(d.key)).sort();
  return [...new Set<string>([...SPECIALIST_CATEGORIES, ...extra])];
}
