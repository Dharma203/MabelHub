import { ledBy } from "@/lib/team-leader";
import { isLeaderRole } from "@/lib/roles";
import type { Db } from "mongodb";
import { withKategori } from "./category-mapping";
import { visibleGroups } from "./e-procurement-backup";
import { specialistScope } from "./specialist-scope";

type Session = { userId: string; role: string };

type RequestAccess = {
  createdBy?: { userId?: string };
  assignedTo?: { userId?: string };
  items?: Array<{ subKategori?: string }>;
};

/** Role yang melihat semua request. */
const SEE_ALL = ["SUPERADMIN", "ADMIN", "ADMIN_SALES"];

/** Pemilik yang request-nya boleh dilihat: Leader = diri + tim, selain itu diri sendiri. */
async function ownerIds(db: Db, session: Session): Promise<string[]> {
  if (!isLeaderRole(session.role)) return [session.userId];
  const team = await db.collection("teams").findOne(ledBy(session.userId));
  return [...new Set<string>([session.userId, ...(team?.memberIds ?? [])])];
}

/**
 * Filter Mongo untuk Sales, Leader, dan role lain yang dibatasi per pemilik.
 * null = role ini tidak dibatasi per pemilik (admin, atau Admin Specialist yang
 * dibatasi per kategori lewat specialistScope).
 */
export async function ownerFilter(
  db: Db,
  session: Session,
): Promise<Record<string, unknown> | null> {
  if (SEE_ALL.includes(session.role) || session.role === "ADMIN_SPECIALIST") return null;
  const ids = await ownerIds(db, session);
  return {
    $or: [
      { "createdBy.userId": { $in: ids } },
      { "assignedTo.userId": { $in: ids } },
    ],
  };
}

/** Apakah user boleh melihat satu dokumen eproc_requests. */
export async function canViewRequest(
  db: Db,
  session: Session,
  /** Minimal berisi items, createdBy, assignedTo, claims, statusUsulan, tanggalSubmit. */
  doc: object,
): Promise<boolean> {
  if (SEE_ALL.includes(session.role)) return true;
  const { createdBy, assignedTo, items } = doc as RequestAccess;
  const owners = [createdBy?.userId, assignedTo?.userId];

  if (session.role === "ADMIN_SPECIALIST") {
    if (owners.includes(session.userId)) return true;
    const viewGroups = visibleGroups(await specialistScope(db, session.userId), doc);
    const tagged = await withKategori(db, items ?? []);
    return tagged.some((it) => (viewGroups as string[] | null)?.includes(it.kategori));
  }

  const ids = await ownerIds(db, session);
  return owners.some((id) => !!id && ids.includes(id));
}
