import { NextResponse } from "next/server";
import { ObjectId } from "mongodb";

import { assertSuperadmin } from "@/lib/auth-server";
import clientPromise, { getDbName } from "@/lib/mongodb";
import { SEGMENT_MAPPED_ROLES, allowsMultiSegment, parseSalesSegment, parseSalesSegments } from "@/lib/sales-segment";

const fail = (error: string, status: number) => NextResponse.json({ error }, { status });

/** Daftar sales beserta segmen (roleSegmen) yang sudah dipetakan. */
export async function GET(req: Request) {
  const auth = assertSuperadmin(req);
  if (!auth.ok) return fail(auth.error, auth.status);

  try {
    const db = (await clientPromise).db(getDbName());
    const users = await db
      .collection("users")
      .find(
        { role: { $in: [...SEGMENT_MAPPED_ROLES] } },
        { projection: { _id: 1, fullName: 1, username: 1, role: 1, isActive: 1, roleSegmen: 1 } },
      )
      .sort({ fullName: 1 })
      .toArray();
    return NextResponse.json({
      data: users.map((u) => ({
        userId: String(u._id),
        fullName: String(u.fullName ?? u.username ?? ""),
        username: String(u.username ?? ""),
        role: String(u.role ?? ""),
        isActive: u.isActive !== false,
        roleSegmen: parseSalesSegments(u.roleSegmen),
      })),
    });
  } catch (e) {
    console.error("Gagal memuat mapping segmen sales", e);
    return fail("Gagal memuat mapping segmen sales", 500);
  }
}

/**
 * Simpan segmen ke field `roleSegmen` di data user: Sales satu teks, Leader Sales daftar.
 * Kosong menghapus mapping.
 */
export async function PATCH(req: Request) {
  const auth = assertSuperadmin(req);
  if (!auth.ok) return fail(auth.error, auth.status);

  const body = (await req.json().catch(() => ({}))) as { userId?: unknown; roleSegmen?: unknown };
  const userId = String(body.userId ?? "");
  if (!ObjectId.isValid(userId)) return fail("User tidak valid", 400);
  const raw = body.roleSegmen;
  const values = Array.isArray(raw) ? raw : raw === null || raw === "" ? [] : [raw];
  if (!values.every((v) => parseSalesSegment(v))) return fail("Segmen harus B2B, B2C, atau B2G", 400);
  const segments = parseSalesSegments(values);

  try {
    const db = (await clientPromise).db(getDbName());
    const users = db.collection("users");
    const filter = { _id: new ObjectId(userId), role: { $in: [...SEGMENT_MAPPED_ROLES] } };
    const user = await users.findOne(filter, { projection: { role: 1 } });
    if (!user) return fail("Sales tidak ditemukan", 404);
    const multi = allowsMultiSegment(String(user.role));
    if (!multi && segments.length > 1) return fail("Hanya Leader Sales yang boleh memiliki lebih dari satu segmen", 400);

    const now = new Date();
    await users.updateOne(
      filter,
      segments.length
        ? { $set: { roleSegmen: multi ? segments : segments[0], updatedAt: now } }
        : { $unset: { roleSegmen: "" }, $set: { updatedAt: now } },
    );
    return NextResponse.json({ ok: true, roleSegmen: segments });
  } catch (e) {
    console.error("Gagal menyimpan mapping segmen sales", e);
    return fail("Gagal menyimpan mapping segmen sales", 500);
  }
}
