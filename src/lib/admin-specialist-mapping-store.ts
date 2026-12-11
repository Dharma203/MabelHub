import type { Db } from "mongodb";

import { ADMIN_MAPPING_COLLECTION, type AdminOption } from "@/lib/admin-specialist-mapping";

let indexReady: Promise<unknown> | undefined;

export function ensureAdminMappingIndexes(db: Db) {
  indexReady ??= db.collection(ADMIN_MAPPING_COLLECTION).createIndex({ userId: 1 }, { unique: true });
  return indexReady;
}

/** Semua user ber-role ADMIN_SPECIALIST, termasuk yang nonaktif. */
export async function findSpecialistAdmins(db: Db): Promise<AdminOption[]> {
  const users = await db
    .collection("users")
    .find({ role: "ADMIN_SPECIALIST" }, { projection: { _id: 1, fullName: 1, username: 1, isActive: 1 } })
    .toArray();

  return users
    .map((u) => ({
      userId: String(u._id),
      fullName: String(u.fullName ?? u.username ?? ""),
      username: String(u.username ?? ""),
      isActive: u.isActive !== false,
    }))
    .sort((a, b) => a.fullName.localeCompare(b.fullName, "id"));
}
