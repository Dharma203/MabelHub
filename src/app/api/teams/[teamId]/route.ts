import { NextResponse } from "next/server";
import clientPromise, { getDbName } from "@/lib/mongodb";
import { assertSuperadmin } from "@/lib/auth-server";
import { ObjectId } from "mongodb";
import { getParams, normStr, toObjectId } from "@/lib/api-helpers";

type TeamDoc = {
  name: string;
  leaderId: string;
  leaderName: string;
  specialistLeaderId?: string;
  specialistLeaderName?: string;
  memberIds: string[];
  createdAt: Date;
  updatedAt: Date;
};

type UserRole = "SUPERADMIN" | "ADMIN" | "LEADER_SALES" | "LEADER_SPECIALIST" | "SALES";
type UserDoc = {
  fullName: string;
  username: string;
  role: UserRole;
  teamId?: string | null;
};

export async function GET(
  req: Request,
  { params } : { params : Promise<{ teamId : string}>}
) {
  const gate = assertSuperadmin(req);
  if (!gate.ok)
    return NextResponse.json({ error: gate.error }, { status: gate.status });

  const { teamId } = await params;
  const oid = toObjectId(teamId);
  if (!oid)
    return NextResponse.json({ error: "teamId tidak valid" }, { status: 400 });

  const client = await clientPromise;
  const db = client.db(getDbName());

  const team = await db.collection<TeamDoc>("teams").findOne({ _id: oid });
  if (!team)
    return NextResponse.json(
      { error: "Team tidak ditemukan" },
      { status: 404 },
    );

  return NextResponse.json({
    data: { ...team, _id: String((team as any)._id) },
  });
}

export async function PUT(
  req: Request,
  { params } : { params : Promise<{ teamId : string}>}
) {
  const gate = assertSuperadmin(req);
  if (!gate.ok)
    return NextResponse.json({ error: gate.error }, { status: gate.status });

  const { teamId } = await params;
  const teamOid = toObjectId(teamId);
  if (!teamOid)
    return NextResponse.json({ error: "teamId tidak valid" }, { status: 400 });

  const body = await req.json().catch(() => ({}));
  const name = body?.name !== undefined ? normStr(body.name) : undefined;

  const $set: any = { updatedAt: new Date() };
  if (name !== undefined) {
    if (!name)
      return NextResponse.json(
        { error: "name tidak boleh kosong" },
        { status: 400 },
      );
    $set.name = name;
  }

  const client = await clientPromise;
  const db = client.db(getDbName());

  // Leader Specialist team: id user baru, atau "" untuk melepas.
  const unset: Record<string, ""> = {};
  let oldSpecialistId: string | undefined;
  let newSpecialistOid: ObjectId | null = null;
  if (body?.specialistLeaderId !== undefined) {
    const next = normStr(body.specialistLeaderId);
    const current = await db.collection<TeamDoc>("teams").findOne({ _id: teamOid });
    if (!current) return NextResponse.json({ error: "Team tidak ditemukan" }, { status: 404 });
    oldSpecialistId = current.specialistLeaderId;
    if (next) {
      newSpecialistOid = toObjectId(next);
      const found = newSpecialistOid
        ? await db.collection<UserDoc>("users").findOne({ _id: newSpecialistOid } as any, { projection: { fullName: 1, username: 1, role: 1, teamId: 1 } })
        : null;
      if (!found || found.role !== "LEADER_SPECIALIST") {
        return NextResponse.json({ error: "specialistLeaderId harus user role=LEADER_SPECIALIST" }, { status: 400 });
      }
      if (found.teamId && next !== oldSpecialistId) {
        return NextResponse.json({ error: "Leader Specialist sudah memiliki team" }, { status: 409 });
      }
      $set.specialistLeaderId = next;
      $set.specialistLeaderName = found.fullName || found.username;
    } else {
      unset.specialistLeaderId = "";
      unset.specialistLeaderName = "";
    }
  }

  try {
    const res = await db
      .collection("teams")
      .findOneAndUpdate(
        { _id: teamOid },
        { $set, ...(Object.keys(unset).length ? { $unset: unset } : {}) },
        { returnDocument: "after" },
      );

    // NOTE: driver versi tertentu bisa return null kalau not found
    const updated = (res as any)?.value ?? res ?? null;
    if (!updated)
      return NextResponse.json(
        { error: "Team tidak ditemukan" },
        { status: 404 },
      );

    if (body?.specialistLeaderId !== undefined) {
      const users = db.collection<UserDoc>("users");
      if (oldSpecialistId && oldSpecialistId !== $set.specialistLeaderId && ObjectId.isValid(oldSpecialistId)) {
        await users.updateOne({ _id: new ObjectId(oldSpecialistId) } as any, { $set: { teamId: null } });
      }
      if (newSpecialistOid) await users.updateOne({ _id: newSpecialistOid } as any, { $set: { teamId } });
    }

    return NextResponse.json({
      data: { ...updated, _id: String(updated._id) },
    });
  } catch (e: any) {
    if (e?.code === 11000) {
      const keys = Object.keys(e?.keyPattern ?? {});
      return NextResponse.json(
        { error: `Duplicate: ${keys.join(", ")}` },
        { status: 409 },
      );
    }
    return NextResponse.json(
      { error: e?.message ?? "Gagal update team" },
      { status: 500 },
    );
  }
}

export async function DELETE(
  req: Request,
  { params } : { params : Promise<{ teamId : string}>}
) {
  const gate = assertSuperadmin(req);
  if (!gate.ok)
    return NextResponse.json({ error: gate.error }, { status: gate.status });

  const { teamId } = await params;
  const teamOid = toObjectId(teamId);
  if (!teamOid)
    return NextResponse.json({ error: "teamId tidak valid" }, { status: 400 });

  const client = await clientPromise;
  const db = client.db(getDbName());

  const teamsCol = db.collection<TeamDoc>("teams");
  const usersCol = db.collection<UserDoc>("users");

  const team = await teamsCol.findOne({ _id: teamOid });
  if (!team)
    return NextResponse.json(
      { error: "Team tidak ditemukan" },
      { status: 404 },
    );

  // hapus team
  await teamsCol.deleteOne({ _id: teamOid });

  // reset teamId untuk leader + members
  const ids = [team.leaderId, team.specialistLeaderId, ...(team.memberIds ?? [])]
    .filter((s): s is string => !!s)
    .map((s) => (ObjectId.isValid(s) ? new ObjectId(s) : null))
    .filter(Boolean) as ObjectId[];

  if (ids.length) {
    await usersCol.updateMany(
      { _id: { $in: ids } },
      { $set: { teamId: null } },
    );
  }

  return NextResponse.json({ ok: true });
}
