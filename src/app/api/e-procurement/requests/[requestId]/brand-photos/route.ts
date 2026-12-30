import { NextResponse } from "next/server";
import clientPromise, { getDbName } from "@/lib/mongodb";
import { assertLoggedIn, assertRole } from "@/lib/auth-server";
import { rolesFor } from "@/lib/permissions";
import { canViewRequest } from "@/lib/eproc-access";
import { notifyRequestParties } from "@/lib/qms-notifications";
import { normalizeBrandKey, photoKeyOf } from "@/lib/eproc-product-fields";
import { adminPhotoView, deletePhotos, isOwnUpload, photoView, type PhotoKeys } from "@/lib/eproc-photos";
import type { ProposalItem } from "@/lib/sales-proposal";
import { unusedByProposal } from "@/lib/sales-proposal-photos";

type RequestPhotoAccess = {
  usulanSales?: { items?: ProposalItem[] };
  brandPhotos?: Record<string, string>;
  brandPhotoKeys?: Record<string, PhotoKeys>;
  adminPhotoKeys?: Record<string, PhotoKeys>;
  createdBy?: { userId?: string };
  assignedTo?: { userId?: string };
  items?: Array<{ fotoId?: string; subKategori?: string; merek?: string; produkAlternatif?: Array<{ merek?: string }> }>;
};

export async function GET(
  req: Request,
  { params }: { params: Promise<{ requestId: string }> },
) {
  const auth = assertLoggedIn(req);
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const { requestId } = await params;
  const client = await clientPromise;
  const db = client.db(getDbName());
  const doc = await db.collection<RequestPhotoAccess>("eproc_requests").findOne(
    { requestId: decodeURIComponent(requestId) },
    {
      projection: {
        _id: 0,
        brandPhotos: 1,
        brandPhotoKeys: 1,
        adminPhotoKeys: 1,
        "createdBy.userId": 1,
        "assignedTo.userId": 1,
        items: 1,
        claims: 1,
        statusUsulan: 1,
        tanggalSubmit: 1,
      },
    },
  );
  if (!doc) {
    return NextResponse.json(
      { error: "Request tidak ditemukan" },
      { status: 404 },
    );
  }

  if (!(await canViewRequest(db, auth.session, doc))) {
    return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
  }

  const rid = decodeURIComponent(requestId);
  return NextResponse.json({ ...photoView({ ...doc, requestId: rid }), ...adminPhotoView({ ...doc, requestId: rid }) });
}

/**
 * Admin atau Leader mengganti foto satu merek dengan hasil unggahan baru (`upload` dari /api/uploads/e-procurement).
 * `scope: "admin"` menyimpan foto Admin Spesialisasi, terpisah dari foto Sales.
 */
export async function PUT(
  req: Request,
  { params }: { params: Promise<{ requestId: string }> },
) {
  // Admin e-proc dan Leader (approval); jangkauan request tetap dicek canViewRequest.
  const auth = assertRole(req, rolesFor("request.detail"));
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const body = await req.json().catch(() => ({}));
  const brand = normalizeBrandKey(String(body?.brand ?? ""));
  if (!brand || !isOwnUpload(body?.upload, auth.session.userId)) {
    return NextResponse.json({ error: "Foto tidak valid, unggah ulang" }, { status: 400 });
  }

  const adminScope = body?.scope === "admin";
  const rid = decodeURIComponent((await params).requestId);
  const db = (await clientPromise).db(getDbName());
  const col = db.collection<RequestPhotoAccess>("eproc_requests");
  const doc = await col.findOne(
    { requestId: rid },
    {
      projection: {
        _id: 0, brandPhotos: 1, brandPhotoKeys: 1, adminPhotoKeys: 1, createdBy: 1, assignedTo: 1,
        items: 1, claims: 1, statusUsulan: 1, tanggalSubmit: 1, "usulanSales.items": 1,
      },
    },
  );
  if (!doc) return NextResponse.json({ error: "Request tidak ditemukan" }, { status: 404 });
  if (!(await canViewRequest(db, auth.session, doc))) {
    return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
  }
  const owner = (doc.items ?? []).find((it) => photoKeyOf(it) === brand);
  const known = !!owner || (doc.items ?? []).some(
    (it) => [it.merek, ...(it.produkAlternatif ?? []).map((p) => p.merek)].some((m) => normalizeBrandKey(m ?? "") === brand),
  );
  // Merek produk alternatif yang belum tersimpan boleh diunggah fotonya bila ada di katalog (sumber dropdown merek).
  const inCatalog =
    known ||
    (await db.collection("katalog_produk").distinct("merek")).some((m) => typeof m === "string" && normalizeBrandKey(m) === brand);
  if (!inCatalog) {
    return NextResponse.json({ error: "Merek tidak ada di request ini" }, { status: 400 });
  }

  const keys: PhotoKeys = { fotoKey: body.upload.fotoKey, thumbKey: body.upload.thumbKey };
  const old = (adminScope ? doc.adminPhotoKeys : doc.brandPhotoKeys)?.[brand];
  await col.updateOne(
    { requestId: rid },
    adminScope
      ? { $set: { [`adminPhotoKeys.${brand}`]: keys, updatedAt: new Date() } }
      : { $set: { [`brandPhotoKeys.${brand}`]: keys, updatedAt: new Date() }, $unset: { [`brandPhotos.${brand}`]: "" } },
  );
  if (old) await deletePhotos(unusedByProposal([old], doc.usulanSales?.items));
  await notifyRequestParties(db, doc, auth.session.userId, {
    title: "Foto Produk Diperbarui",
    message: `${rid} · foto ${owner?.merek || body.brand} diganti oleh ${auth.session.fullName || "User"}`,
    link: `/qms/sales/eproc/${encodeURIComponent(rid)}`,
    requestId: rid,
  });

  const salesKeys = adminScope ? doc.brandPhotoKeys : { ...doc.brandPhotoKeys, [brand]: keys };
  const adminKeys = adminScope ? { ...doc.adminPhotoKeys, [brand]: keys } : doc.adminPhotoKeys;
  return NextResponse.json({
    ...photoView({
      requestId: rid,
      brandPhotos: adminScope ? doc.brandPhotos : Object.fromEntries(Object.entries(doc.brandPhotos ?? {}).filter(([b]) => b !== brand)),
      brandPhotoKeys: salesKeys,
    }),
    ...adminPhotoView({ requestId: rid, adminPhotoKeys: adminKeys }),
  });
}
