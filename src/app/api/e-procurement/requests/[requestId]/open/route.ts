import { NextResponse } from "next/server";
import { notifyRequestParties } from "@/lib/qms-notifications";
import clientPromise, { getDbName } from "@/lib/mongodb";
import { assertEProcAdmin } from "@/lib/auth-server";
import { claimRequest, scopeItems, withViewerClaims } from "@/lib/e-procurement-claims";
import { visibleGroups } from "@/lib/e-procurement-backup";
import { specialistScope } from "@/lib/specialist-scope";

/**
 * Buka request untuk dikerjakan: klaim kategori yang belum dipegang dan mulai
 * timer drafting per kategori. Hitungan tiap kategori hanya diisi sekali.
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

  const client = await clientPromise;
  const db = client.db(getDbName());

  const scope = await specialistScope(db, auth.session.userId);
  const viewer = {
    userId: auth.session.userId,
    fullName: auth.session.fullName,
    groups: scope.groups,
  };
  const result = await claimRequest(db, viewer, rid, "open");
  if (!result.ok) {
    return NextResponse.json({ error: result.error }, { status: result.status });
  }

  await notifyRequestParties(db, result.doc, auth.session.userId, {
    title: "Request Mulai Dikerjakan",
    message: `${rid} dibuka oleh ${viewer.fullName}`,
    link: `/qms/sales/eproc/${encodeURIComponent(rid)}`,
    requestId: rid,
  });

  const viewGroups = visibleGroups(scope, result.doc);
  return NextResponse.json({
    data: withViewerClaims(await scopeItems(db, result.doc, viewGroups), { ...viewer, viewGroups }),
  });
}
