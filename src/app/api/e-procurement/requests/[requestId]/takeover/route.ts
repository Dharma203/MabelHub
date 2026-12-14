import { NextResponse } from "next/server";
import clientPromise, { getDbName } from "@/lib/mongodb";
import { assertRole } from "@/lib/auth-server";
import { scopeItems, takeOverCategory, withViewerClaims } from "@/lib/e-procurement-claims";
import { visibleGroups } from "@/lib/e-procurement-backup";
import { specialistScope } from "@/lib/specialist-scope";

/** PIC backup mengambil, atau mengambil alih, satu kategori pada request. */
export async function POST(
  req: Request,
  { params }: { params: Promise<{ requestId: string }> },
) {
  const auth = assertRole(req, ["ADMIN_SPECIALIST"]);
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const { requestId } = await params;
  const body = await req.json().catch(() => ({}));

  const client = await clientPromise;
  const db = client.db(getDbName());
  const scope = await specialistScope(db, auth.session.userId);
  const viewer = {
    userId: auth.session.userId,
    fullName: auth.session.fullName,
    groups: scope.groups,
  };

  const result = await takeOverCategory(
    db,
    scope,
    viewer.fullName,
    decodeURIComponent(requestId),
    String(body?.group ?? ""),
  );
  if (!result.ok) {
    return NextResponse.json({ error: result.error }, { status: result.status });
  }
  const viewGroups = visibleGroups(scope, result.doc);
  return NextResponse.json({
    data: withViewerClaims(await scopeItems(db, result.doc, viewGroups), { ...viewer, viewGroups }),
  });
}
