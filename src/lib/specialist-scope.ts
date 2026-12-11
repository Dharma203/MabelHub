import type { Db } from "mongodb";
import { toObjectId } from "./api-helpers";
import { categoryKeys } from "./categories";
import { backupFamily, type SpecialistCategory } from "./roles";

export type SpecialistScope = {
  /** Kategori yang dipegang admin ini; null = bukan Admin Specialist (tanpa batasan). */
  groups: SpecialistCategory[] | null;
  /** Kategori yang boleh dilihat: milik sendiri plus keluarga backup-nya. */
  viewGroups: SpecialistCategory[] | null;
  /** Sub-kategori dari viewGroups; null = tanpa batasan, [] = tidak ada yang cocok. */
  subKategori: string[] | null;
};

/**
 * Cakupan admin. Admin Specialist melihat sub-kategori dari kategorinya dan
 * keluarga backup-nya (ketiga subgrup Elektronik); role lain tanpa batasan.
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
  if (!user || user.isActive === false) return { groups: [], viewGroups: [], subKategori: [] };
  if (user.role !== "ADMIN_SPECIALIST") return { groups: null, viewGroups: null, subKategori: null };

  const owned: unknown[] = Array.isArray(user.specialistCategories)
    ? user.specialistCategories
    : [];
  const all = await categoryKeys(db);
  const groups = all.filter((g) => owned.includes(g));
  if (groups.length === 0) return { groups, viewGroups: [], subKategori: [] };
  const viewGroups = all.filter((g) =>
    groups.some((own) => backupFamily(own).includes(g)),
  );

  const maps = await db
    .collection("category_mappings")
    .find(
      { group: { $in: viewGroups }, aktif: true },
      { projection: { _id: 0, subKategori: 1 } },
    )
    .toArray();

  return {
    groups,
    viewGroups,
    subKategori: maps
      .map((m) => String(m.subKategori ?? "").trim())
      .filter((v) => v !== ""),
  };
}
