import type { Db } from "mongodb";
import { toObjectId } from "./api-helpers";
import { categoryKeys } from "./categories";
import type { SpecialistScope } from "./e-procurement-backup";
// import { backupFamily } from "./roles"; // dipakai lagi saat backup diaktifkan

export type { SpecialistScope };

/**
 * Cakupan admin. Admin Specialist melihat sub-kategori dari kategorinya; keluarga
 * backup-nya (ketiga subgrup Elektronik) baru terlihat per request lewat
 * visibleGroups/visibilityFilter. Role lain tanpa batasan.
 */
export async function specialistScope(
  db: Db,
  userId: string,
): Promise<SpecialistScope> {
  const empty = { userId, backupRules: [], activeSpecialistIds: [] };
  const _id = toObjectId(userId);
  const user = _id
    ? await db.collection("users").findOne(
        { _id },
        { projection: { _id: 0, role: 1, isActive: 1, specialistCategories: 1 } },
      )
    : null;
  if (!user || user.isActive === false) return { ...empty, groups: [], subKategori: [] };
  if (user.role !== "ADMIN_SPECIALIST") return { ...empty, groups: null, subKategori: null };

  const owned: unknown[] = Array.isArray(user.specialistCategories)
    ? user.specialistCategories
    : [];
  const all = await categoryKeys(db);
  const groups = all.filter((g) => owned.includes(g));
  if (groups.length === 0) return { ...empty, groups, subKategori: [] };
  // BACKUP DINONAKTIFKAN SEMENTARA: admin hanya melihat kategorinya sendiri.
  // Untuk mengaktifkan lagi: hapus baris `backupGroups` kosong di bawah, lalu buka comment ini
  // (dan impor `backupFamily` dari "./roles" di bagian atas file).
  // const backupGroups = all.filter(
  //   (g) => !groups.includes(g) && groups.some((own) => backupFamily(own).includes(g)),
  // );
  const backupGroups: string[] = [];

  const maps = await db
    .collection("category_mappings")
    .find(
      { group: { $in: [...groups, ...backupGroups] }, aktif: true },
      { projection: { _id: 0, group: 1, subKategori: 1, picUtamaId: 1 } },
    )
    .toArray();
  const subKategoriOf = (wanted: readonly string[]) =>
    maps
      .filter((m) => wanted.includes(String(m.group)))
      .map((m) => String(m.subKategori ?? "").trim())
      .filter((v) => v !== "");

  const specialists = backupGroups.length
    ? await db
        .collection("users")
        .find({ role: "ADMIN_SPECIALIST", isActive: { $ne: false } }, { projection: { _id: 1 } })
        .toArray()
    : [];
  const activeSpecialistIds = specialists.map((u) => String(u._id));

  return {
    userId,
    groups,
    subKategori: subKategoriOf(groups),
    // PIC utama grup dianggap tidak tersedia bila belum ditetapkan, hilang, atau nonaktif.
    backupRules: backupGroups.map((group) => ({
      group,
      subKategori: subKategoriOf([group]),
      primaryUnavailable: !maps.some(
        (m) => m.group === group && activeSpecialistIds.includes(String(m.picUtamaId)),
      ),
    })),
    activeSpecialistIds,
  };
}
