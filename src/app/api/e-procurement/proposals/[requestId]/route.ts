import { NextResponse } from "next/server";

import { assertRole } from "@/lib/auth-server";
import clientPromise, { getDbName } from "@/lib/mongodb";
import { PROPOSAL_ROLES, parseProposalInput } from "@/lib/sales-proposal";
import { deleteProposal, getProposalDetail, saveProposal } from "@/lib/sales-proposal-store";

export const runtime = "nodejs";

type Context = { params: Promise<{ requestId: string }> };

export async function GET(req: Request, { params }: Context) {
  const auth = assertRole(req, PROPOSAL_ROLES);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });

  try {
    const { requestId } = await params;
    const db = (await clientPromise).db(getDbName());
    const result = await getProposalDetail(db, auth.session, decodeURIComponent(requestId));
    if (!result.ok) return NextResponse.json({ error: result.error }, { status: result.status });
    return NextResponse.json({ data: result.data });
  } catch (e) {
    console.error("Gagal memuat usulan sales", e);
    return NextResponse.json({ error: "Gagal memuat usulan sales" }, { status: 500 });
  }
}

export async function DELETE(req: Request, { params }: Context) {
  const auth = assertRole(req, PROPOSAL_ROLES);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });

  try {
    const { requestId } = await params;
    const db = (await clientPromise).db(getDbName());
    const result = await deleteProposal(db, auth.session, decodeURIComponent(requestId));
    if (!result.ok) return NextResponse.json({ error: result.error }, { status: result.status });
    return NextResponse.json({ data: { requestId: decodeURIComponent(requestId) } });
  } catch (e) {
    console.error("Gagal menghapus usulan sales", e);
    return NextResponse.json({ error: "Gagal menghapus usulan sales" }, { status: 500 });
  }
}

/** Simpan usulan pada request yang sudah ada; usulan lama menjadi revisi. */
export async function PUT(req: Request, { params }: Context) {
  const auth = assertRole(req, PROPOSAL_ROLES);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });

  const parsed = parseProposalInput(await req.json().catch(() => null));
  if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 });

  try {
    const { requestId } = await params;
    const db = (await clientPromise).db(getDbName());
    const result = await saveProposal(db, auth.session, parsed.value, decodeURIComponent(requestId));
    if (!result.ok) return NextResponse.json({ error: result.error }, { status: result.status });
    return NextResponse.json({ data: { requestId: result.requestId, proposal: result.proposal } });
  } catch (e) {
    console.error("Gagal menyimpan usulan sales", e);
    return NextResponse.json({ error: "Gagal menyimpan usulan sales" }, { status: 500 });
  }
}
