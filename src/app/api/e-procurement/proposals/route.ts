import { NextResponse } from "next/server";

import { assertRole } from "@/lib/auth-server";
import clientPromise, { getDbName } from "@/lib/mongodb";
import { projectsByRequest } from "@/lib/procurement-sph";
import { PROPOSAL_ROLES, parseProposalInput } from "@/lib/sales-proposal";
import { listProposalRequests, listProposals, listSalesOptions, saveProposal } from "@/lib/sales-proposal-store";

export const runtime = "nodejs";

/**
 * `paginated=1`: daftar usulan. Tanpa itu: data awal form (request yang boleh dipilih,
 * pilihan sales, dan riwayat produk manual).
 */
export async function GET(req: Request) {
  const auth = assertRole(req, PROPOSAL_ROLES);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });

  try {
    const db = (await clientPromise).db(getDbName());
    const { searchParams } = new URL(req.url);
    if (searchParams.get("paginated") === "1") {
      const page = await listProposals(db, auth.session, searchParams);
      const projects = await projectsByRequest(db, page.data.map((r) => String(r.requestId)));
      return NextResponse.json({ ...page, data: page.data.map((r) => ({ ...r, projects: projects.get(String(r.requestId)) })) });
    }
    const [list, sales] = await Promise.all([
      listProposalRequests(db, auth.session),
      listSalesOptions(db, auth.session),
    ]);
    return NextResponse.json({ data: { ...list, sales } });
  } catch (e) {
    console.error("Gagal memuat data usulan sales", e);
    return NextResponse.json({ error: "Gagal memuat data usulan sales" }, { status: 500 });
  }
}

/** Usulan tanpa request: membuat dokumen baru dengan requestId standar. */
export async function POST(req: Request) {
  const auth = assertRole(req, PROPOSAL_ROLES);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });

  const parsed = parseProposalInput(await req.json().catch(() => null));
  if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 });

  try {
    const db = (await clientPromise).db(getDbName());
    const result = await saveProposal(db, auth.session, parsed.value, null);
    if (!result.ok) return NextResponse.json({ error: result.error }, { status: result.status });
    return NextResponse.json(
      { data: { requestId: result.requestId, proposal: result.proposal } },
      { status: 201 },
    );
  } catch (e) {
    console.error("Gagal menyimpan usulan sales", e);
    return NextResponse.json({ error: "Gagal menyimpan usulan sales" }, { status: 500 });
  }
}
