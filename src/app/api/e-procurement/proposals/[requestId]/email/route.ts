import { ObjectId } from "mongodb";
import { NextResponse } from "next/server";

import { assertRole } from "@/lib/auth-server";
import { isMailConfigured } from "@/lib/mailer";
import clientPromise, { getDbName } from "@/lib/mongodb";
import { QUOTATION_COMPANIES } from "@/lib/quotation";
import { PROPOSAL_ROLES, proposalQuotationItems, proposalTotal } from "@/lib/sales-proposal";
import { canAccessProposal } from "@/lib/sales-proposal-store";
import { MAX_SPH_PDF_BYTES, sendSphEmail, withEmail } from "@/lib/sph-email-send";

export const runtime = "nodejs";

const fail = (error: string, status: number) => NextResponse.json({ error }, { status });

/** Kirim PDF SPH Mandiri yang baru disimpan ke Sales pemiliknya dan Leader Sales timnya. */
export async function POST(req: Request, { params }: { params: Promise<{ requestId: string }> }) {
  const auth = assertRole(req, PROPOSAL_ROLES);
  if (!auth.ok) return fail(auth.error, auth.status);

  const file = (await req.formData().catch(() => null))?.get("file");
  if (!(file instanceof Blob)) return fail("File SPH wajib dikirim", 400);
  if (file.size === 0 || file.size > MAX_SPH_PDF_BYTES) return fail("Ukuran PDF tidak valid (maks. 10 MB)", 413);

  try {
    const requestId = decodeURIComponent((await params).requestId);
    const db = (await clientPromise).db(getDbName());
    const doc = await db.collection("eproc_requests").findOne({ requestId });
    const proposal = doc?.usulanSales;
    if (!doc || !proposal) return fail("Usulan tidak ditemukan", 404);
    if (!(await canAccessProposal(db, auth.session, doc as never))) return fail("Request ini di luar akses Anda", 403);
    if (!isMailConfigured()) return NextResponse.json({ data: { sent: 0, total: 0, skipped: "SMTP belum dikonfigurasi" } });

    const salesId = String(proposal.sales.userId);
    const teams = await db.collection("teams").find({ memberIds: salesId }, { projection: { leaderId: 1 } }).toArray();
    const ids = (values: string[]) => values.filter((id) => ObjectId.isValid(id)).map((id) => new ObjectId(id));
    const users = await db
      .collection("users")
      .find(
        {
          isActive: { $ne: false },
          $or: [
            { _id: { $in: ids([salesId]) } },
            { _id: { $in: ids(teams.map((t) => String(t.leaderId ?? ""))) }, role: "LEADER_SALES" },
          ],
        },
        { projection: { fullName: 1, username: 1, email: 1 } },
      )
      .toArray();
    const recipients = withEmail(users);
    if (recipients.length === 0) return NextResponse.json({ data: { sent: 0, total: 0, skipped: "Tidak ada penerima dengan email" } });

    // Isi email dihitung dari usulan tersimpan, bukan dari kiriman klien.
    const result = await sendSphEmail(db, recipients, file, {
      mandiri: true,
      number: proposal.noSurat,
      company: QUOTATION_COMPANIES.find((c) => c.key === proposal.perusahaan)?.name ?? proposal.perusahaan,
      requestId,
      pemohon: proposal.pemohon,
      issuedBy: auth.session.fullName,
      lines: proposalQuotationItems(proposal).map((l) => ({
        name: l.merek ?? "",
        qty: Number(l.qty),
        price: Number(l.hargaPenawaran),
        subtotal: Number(l.hargaPenawaran) * Number(l.qty),
      })),
      total: proposalTotal(proposal.items),
    });
    return NextResponse.json({ data: result });
  } catch (e) {
    console.error("Gagal mengirim email SPH Mandiri", e);
    return fail("Gagal mengirim email", 500);
  }
}
