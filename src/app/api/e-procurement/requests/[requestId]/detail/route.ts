import { NextResponse } from "next/server";
import clientPromise, { getDbName } from "@/lib/mongodb";
import { assertRole } from "@/lib/auth-server";
import { rolesFor } from "@/lib/permissions";
import { backupActions, scopeItems, withViewerClaims } from "@/lib/e-procurement-claims";
import { canViewRequest } from "@/lib/eproc-access";
import { photoViewForItems } from "@/lib/eproc-photos";
import { withProductNames } from "@/lib/product-names";
import { visibleGroups } from "@/lib/e-procurement-backup";
import { specialistScope } from "@/lib/specialist-scope";

/**
 * Detail lengkap satu request untuk halaman /e-procurement-response/[requestId].
 * Berbeda dari GET /api/e-procurement/requests/[requestId] yang mengembalikan
 * bentuk formulir revisi; endpoint ini hanya membaca apa adanya.
 */
export async function GET(
  req: Request,
  { params }: { params: Promise<{ requestId: string }> },
) {
  // Leader membuka detail dari halaman approval; canViewRequest membatasinya ke timnya.
  const auth = assertRole(req, rolesFor("request.detail"));
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const { requestId } = await params;
  const rid = decodeURIComponent(requestId);

  const client = await clientPromise;
  const db = client.db(getDbName());
  const doc = await db
    .collection("eproc_requests")
    .findOne({ requestId: rid }, { projection: { _id: 0 } });

  if (!doc) {
    return NextResponse.json(
      { error: "Request tidak ditemukan" },
      { status: 404 },
    );
  }

  if (!(await canViewRequest(db, auth.session, doc))) {
    return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
  }

  const scope = await specialistScope(db, auth.session.userId);
  const viewer = {
    userId: auth.session.userId,
    fullName: auth.session.fullName,
    groups: scope.groups,
    viewGroups: visibleGroups(scope, doc),
  };
  const data = withViewerClaims(
    await scopeItems(db, doc, viewer.viewGroups),
    viewer,
  );

  return NextResponse.json(
    {
      data: {
        ...data,
        ...("items" in data && Array.isArray(data.items) ? { items: await withProductNames(db, data.items) } : {}),
        ...photoViewForItems({ ...doc, requestId: rid }, data.items),
        brandPhotoKeys: undefined,
        adminPhotoKeys: undefined,
        backupActions: await backupActions(db, scope, doc),
      },
      serverNow: new Date().toISOString(),
    },
    {
      headers: {
        "Cache-Control": "no-store, no-cache, must-revalidate, proxy-revalidate",
      },
    },
  );
}
