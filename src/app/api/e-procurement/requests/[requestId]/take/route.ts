import { NextResponse } from "next/server";
import clientPromise, { getDbName } from "@/lib/mongodb";
import { assertEProcAdmin } from "@/lib/auth-server";
import { claimRequest, scopeItems, withViewerClaims } from "@/lib/e-procurement-claims";
import { specialistScope } from "@/lib/specialist-scope";

/** Klaim semua kategori request yang ada di cakupan admin dan belum dipegang. */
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

  const client = await clientPromise;
  const db = client.db(getDbName());

  const { groups, viewGroups } = await specialistScope(db, auth.session.userId);
  const viewer = {
    userId: auth.session.userId,
    fullName: auth.session.fullName,
    groups,
    viewGroups,
  };
  const result = await claimRequest(db, viewer, rid, "take");
  if (!result.ok) {
    return NextResponse.json({ error: result.error }, { status: result.status });
  }

  return NextResponse.json({
    data: withViewerClaims(await scopeItems(db, result.doc, viewGroups), viewer),
  });
}
