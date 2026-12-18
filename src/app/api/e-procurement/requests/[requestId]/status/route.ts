import { NextResponse } from "next/server";
import clientPromise, { getDbName } from "@/lib/mongodb";
import { assertEProcAdmin } from "@/lib/auth-server";
import { canTransition, normalizeStatus } from "@/lib/e-procurement-status";
import {
  categoryStatus,
  requestGroups,
  scopeItems,
  syncRequestStatus,
  withViewerClaims,
  type ClaimStatus,
  type Claims,
} from "@/lib/e-procurement-claims";
import { visibleGroups } from "@/lib/e-procurement-backup";
import { notifyRequestParties } from "@/lib/qms-notifications";
import { specialistScope } from "@/lib/specialist-scope";

type StatusDoc = {
  requestId: string;
  statusUsulan?: string | null;
  statusUsulanResolvedAt?: Date | null;
  items?: Array<{ subKategori?: string }>;
  claims?: Claims;
  createdBy?: { userId?: string };
  assignedTo?: { userId?: string };
};

/** Status yang boleh dipilih dari halaman detail. */
const SELECTABLE = ["Drafting", "Hold", "Cancel"] as const;

/**
 * Pindahkan status dari halaman detail: Hold, Cancel, atau kembali ke Drafting.
 * Done berasal dari status barang (admin-response), bukan dari sini.
 * Admin Specialist mengubah status kategorinya sendiri; statusUsulan request
 * dihitung ulang dari semua kategori (syncRequestStatus).
 */
export async function POST(
  req: Request,
  { params }: { params: Promise<{ requestId: string }> },
) {
  const auth = assertEProcAdmin(req);
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const { requestId } = await params;
  const rid = decodeURIComponent(requestId);

  const body = await req.json().catch(() => ({}));
  const target = normalizeStatus(body?.status);
  if (!(SELECTABLE as readonly string[]).includes(target)) {
    return NextResponse.json(
      { error: "Status harus salah satu dari: Drafting, Hold, Cancel" },
      { status: 400 },
    );
  }

  const client = await clientPromise;
  const db = client.db(getDbName());
  const col = db.collection<StatusDoc>("eproc_requests");

  const existing = await col.findOne(
    { requestId: rid },
    {
      projection: {
        _id: 0,
        requestId: 1,
        statusUsulan: 1,
        statusUsulanResolvedAt: 1,
        items: 1,
        claims: 1,
        createdBy: 1,
        assignedTo: 1,
      },
    },
  );

  if (!existing) {
    return NextResponse.json(
      { error: "Request tidak ditemukan" },
      { status: 404 },
    );
  }

  const scope = await specialistScope(db, auth.session.userId);
  const { groups } = scope;
  const viewer = {
    userId: auth.session.userId,
    fullName: auth.session.fullName,
    groups,
  };
  const claims: Claims = existing.claims ?? {};
  const next = target as ClaimStatus;
  const now = new Date();
  const notifyStatus = () =>
    notifyRequestParties(db, existing, auth.session.userId, {
      title: "Status Request Berubah",
      message: `${rid} diubah ke ${next} oleh ${auth.session.fullName}`,
      link: `/qms/sales/eproc/${encodeURIComponent(rid)}`,
      requestId: rid,
    });

  if (groups === null) {
    // ADMIN/SUPERADMIN: statusUsulan dan setiap klaim ikut berubah.
    const current = normalizeStatus(existing.statusUsulan);
    if (!canTransition(current, next)) {
      return NextResponse.json(
        { error: `Status ${current} tidak bisa diubah ke ${next}` },
        { status: 409 },
      );
    }
    const set: Record<string, unknown> = { updatedAt: now, statusUsulan: next };
    for (const g of Object.keys(claims)) {
      set[`claims.${g}.status`] = next;
      set[`claims.${g}.statusAt`] = now;
    }
    // Sama seperti admin-response: waktu selesai dipakai dashboard untuk rata-rata
    // respons; kembali ke Drafting menghapusnya.
    set.statusUsulanResolvedAt =
      next === "Hold" || next === "Cancel" ? (existing.statusUsulanResolvedAt ?? now) : null;

    const doc = await col.findOneAndUpdate(
      { requestId: rid },
      { $set: set },
      { returnDocument: "after", projection: { _id: 0 } },
    );
    if (!doc) {
      return NextResponse.json({ error: "Request tidak ditemukan" }, { status: 404 });
    }
    await notifyStatus();
    const viewGroups = visibleGroups(scope, doc);
    return NextResponse.json({
      data: withViewerClaims(await scopeItems(db, doc, viewGroups), { ...viewer, viewGroups }),
    });
  }

  const reqGroups = await requestGroups(db, existing.items ?? []);
  const ownGroups = reqGroups.filter((g) => claims[g]?.userId === auth.session.userId);
  if (ownGroups.length === 0) {
    return NextResponse.json(
      { error: "Ambil kategori request ini terlebih dahulu" },
      { status: 403 },
    );
  }
  // Hanya kategori milik admin ini yang transisinya sah; sisanya tidak disentuh.
  const applicable = ownGroups.filter((g) => canTransition(categoryStatus(claims, g), next));
  if (applicable.length === 0) {
    return NextResponse.json(
      { error: `Status kategori Anda tidak bisa diubah ke ${next}` },
      { status: 409 },
    );
  }

  const set: Record<string, unknown> = { updatedAt: now };
  for (const g of applicable) {
    set[`claims.${g}.status`] = next;
    set[`claims.${g}.statusAt`] = now;
  }
  const updated = await col.findOneAndUpdate(
    { requestId: rid },
    { $set: set },
    { returnDocument: "after", projection: { _id: 0 } },
  );
  if (!updated) {
    return NextResponse.json({ error: "Request tidak ditemukan" }, { status: 404 });
  }

  const doc = await syncRequestStatus(db, updated);
  await notifyStatus();
  const viewGroups = visibleGroups(scope, doc);
  return NextResponse.json({
    data: withViewerClaims(await scopeItems(db, doc, viewGroups), { ...viewer, viewGroups }),
  });
}
