import type { Db } from "mongodb";
import { toObjectId } from "./api-helpers";
import { SPECIALIST_CATEGORIES, type SpecialistCategory } from "./roles";

export type SpecialistScope = {
  /** Kategori yang dipegang admin ini; null = bukan Admin Specialist (tanpa batasan). */
  groups: SpecialistCategory[] | null;
  /** Sub-kategori dari kategori tersebut; null = tanpa batasan, [] = tidak ada yang cocok. */
  subKategori: string[] | null;
};

/**
 * Cakupan admin. Admin Specialist hanya melihat sub-kategori dari kategori yang
 * dimilikinya; SUPERADMIN/ADMIN dan role lain tanpa batasan.
 */
export async function specialistScope(
  db: Db,
  userId: string,
): Promise<SpecialistScope> {
  const _id = toObjectId(userId);
  const user = _id
    ? await db.collection("users").findOne(
        { _id },
        { projection: { _id: 0, role: 1, isActive: 1, specialistCategories: 1 } },
      )
    : null;
  if (!user || user.isActive === false) return { groups: [], subKategori: [] };
  if (user.role !== "ADMIN_SPECIALIST") return { groups: null, subKategori: null };

  const owned: unknown[] = Array.isArray(user.specialistCategories)
    ? user.specialistCategories
    : [];
  const groups = SPECIALIST_CATEGORIES.filter((g) => owned.includes(g));
  if (groups.length === 0) return { groups, subKategori: [] };

  const maps = await db
    .collection("category_mappings")
    .find(
      { group: { $in: groups }, aktif: true },
      { projection: { _id: 0, subKategori: 1 } },
    )
    .toArray();

  return {
    groups,
    subKategori: maps
      .map((m) => String(m.subKategori ?? "").trim())
      .filter((v) => v !== ""),
  };
}

