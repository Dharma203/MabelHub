import { NextResponse } from "next/server";

import { toObjectId } from "@/lib/api-helpers";
import { assertLoggedIn } from "@/lib/auth-server";
import { canViewRequest } from "@/lib/eproc-access";
import clientPromise, { getDbName } from "@/lib/mongodb";

type UserDoc = { _id: unknown; fullName?: string; username?: string; specialistCategories?: string[] };

const nameOf = (u: UserDoc) => String(u.fullName || u.username || "").trim();

/**
 * Nama untuk diagram alur: Leader Specialist tim pemilik request (semua Leader Specialist bila timnya
 * belum punya), dan Admin Specialist aktif per kategori yang bisa mengambil pekerjaan.
 */
export async function GET(req: Request, { params }: { params: Promise<{ requestId: string }> }) {
  const auth = assertLoggedIn(req);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });

  try {
    const requestId = decodeURIComponent((await params).requestId);
    const db = (await clientPromise).db(getDbName());
    const doc = await db
      .collection("eproc_requests")
      .findOne({ requestId }, { projection: { _id: 0, items: 1, createdBy: 1, assignedTo: 1, claims: 1, statusUsulan: 1, tanggalSubmit: 1 } });
    if (!doc) return NextResponse.json({ error: "Request tidak ditemukan" }, { status: 404 });
    if (!(await canViewRequest(db, auth.session, doc))) return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });

    const owners = [doc.createdBy?.userId, doc.assignedTo?.userId].filter(Boolean);
    const teams = await db
      .collection("teams")
      .find({ $or: [{ memberIds: { $in: owners } }, { leaderId: { $in: owners } }] }, { projection: { specialistLeaderId: 1 } })
      .toArray();
    const leaderIds = teams.map((t) => toObjectId(String(t.specialistLeaderId ?? ""))).filter((id) => !!id);

    const users = db.collection<UserDoc>("users");
    const projection = { fullName: 1, username: 1, specialistCategories: 1 };
    const [leaders, specialists] = await Promise.all([
      users
        .find({ role: "LEADER_SPECIALIST", isActive: { $ne: false }, ...(leaderIds.length ? { _id: { $in: leaderIds } } : {}) } as object, { projection })
        .toArray(),
      users.find({ role: "ADMIN_SPECIALIST", isActive: { $ne: false } }, { projection }).toArray(),
    ]);

    const candidates: Record<string, string[]> = {};
    for (const user of specialists) {
      for (const group of user.specialistCategories ?? []) (candidates[group] ??= []).push(nameOf(user));
    }
    return NextResponse.json({ data: { leaders: leaders.map(nameOf), candidates } });
  } catch (e) {
    console.error("Gagal memuat PIC alur", e);
    return NextResponse.json({ error: "Gagal memuat nama PIC" }, { status: 500 });
  }
}
