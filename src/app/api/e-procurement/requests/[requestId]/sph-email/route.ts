import { ObjectId } from "mongodb";
import { NextResponse } from "next/server";

import { assertRole } from "@/lib/auth-server";
import { rolesFor } from "@/lib/permissions";
import { canViewRequest } from "@/lib/eproc-access";
import { isMailConfigured, sendMail } from "@/lib/mailer";
import clientPromise, { getDbName } from "@/lib/mongodb";
import { requestPartyIds } from "@/lib/qms-notifications";
import { quotationItemsOf } from "@/lib/sales-proposal";
import { groupQuotationItems } from "@/lib/quotation";
import { newSphKey, sphDownloadUrl } from "@/lib/sph-download";
import { buildSphEmail } from "@/lib/sph-email";
import { getStorage } from "@/lib/storage";

export const runtime = "nodejs";

const MAX_PDF_BYTES = 10 * 1024 * 1024;
/** Role yang selalu menerima SPH; Leader dan Sales hanya yang terkait request. */
const ALWAYS_NOTIFIED = ["ADMIN_PROCUREMENT", "ADMIN_PURCHASING"];
const RELATED_ROLES = ["LEADER_SALES", "LEADER_SPECIALIST", "SALES"];

const fail = (error: string, status: number) => NextResponse.json({ error }, { status });

/** Kirim PDF SPH yang baru diterbitkan ke Leader, Sales, Admin Procurement, dan Admin Purchasing terkait. */
export async function POST(req: Request, { params }: { params: Promise<{ requestId: string }> }) {
  const auth = assertRole(req, rolesFor("sph.email"), "ADMIN/LEADER only");
  if (!auth.ok) return fail(auth.error, auth.status);

  const form = await req.formData().catch(() => null);
  const file = form?.get("file");
  const number = String(form?.get("number") ?? "").trim();
  const companyKey = String(form?.get("company") ?? "").trim();
  if (!(file instanceof Blob) || !number) return fail("File SPH dan nomor surat wajib dikirim", 400);
  if (file.size === 0 || file.size > MAX_PDF_BYTES) return fail("Ukuran PDF tidak valid (maks. 10 MB)", 413);

  const rid = decodeURIComponent((await params).requestId);
  const db = (await clientPromise).db(getDbName());
  const doc = await db.collection("eproc_requests").findOne({ requestId: rid });
  if (!doc) return fail("Request tidak ditemukan", 404);
  if (!(await canViewRequest(db, auth.session, doc))) return fail("FORBIDDEN", 403);

  if (!isMailConfigured()) return NextResponse.json({ data: { sent: 0, total: 0, skipped: "SMTP belum dikonfigurasi" } });

  const related = (await requestPartyIds(db, doc)).filter((id) => ObjectId.isValid(id)).map((id) => new ObjectId(id));
  const users = await db
    .collection("users")
    .find(
      {
        isActive: { $ne: false },
        $or: [{ _id: { $in: related }, role: { $in: RELATED_ROLES } }, { role: { $in: ALWAYS_NOTIFIED } }],
      },
      { projection: { fullName: 1, username: 1, email: 1 } },
    )
    .toArray();
  const recipients = users.filter((u) => typeof u.email === "string" && u.email.includes("@"));
  if (recipients.length === 0) return NextResponse.json({ data: { sent: 0, total: 0, skipped: "Tidak ada penerima dengan email" } });

  // Isi email dihitung dari data request di server, bukan dari kiriman klien.
  const group = groupQuotationItems(quotationItemsOf(doc)).find((g) => g.key === companyKey);
  if (!group) return fail("Penyedia tidak ditemukan di request ini", 404);

  const pdf = Buffer.from(await file.arrayBuffer());
  const filename = `SPH ${number.replace(/[\\/:*?"<>|]/g, "-")}.pdf`;
  let downloadUrl: string | undefined;
  if (process.env.APP_URL) {
    try {
      const key = newSphKey();
      await getStorage().put(key, pdf, "application/pdf");
      downloadUrl = sphDownloadUrl(process.env.APP_URL, key, filename);
    } catch (e) {
      console.error("Gagal menyimpan PDF SPH untuk tautan unduh", e);
    }
  }
  const mail = buildSphEmail({
    number,
    company: group.label,
    requestId: rid,
    pemohon: String(doc.pemohon ?? ""),
    issuedBy: auth.session.fullName,
    issuedAt: new Date(),
    lines: group.lines.map((l) => ({ name: l.name, qty: l.qty, price: l.price, subtotal: l.subtotal })),
    total: group.total,
    downloadUrl,
  });
  const results = await Promise.allSettled(
    recipients.map((u) =>
      sendMail({ to: String(u.email), ...mail, attachments: [{ filename, content: pdf, contentType: "application/pdf" }] }),
    ),
  );
  const failed = recipients.filter((_, i) => results[i].status === "rejected");
  results.forEach((r) => r.status === "rejected" && console.error("Gagal mengirim email SPH", r.reason));

  await db.collection("eproc_history").insertOne({
    requestId: rid,
    action: [
      `Email SPH ${number} terkirim ke ${recipients.length - failed.length} dari ${recipients.length} penerima`,
      failed.length ? `gagal: ${failed.map((u) => u.fullName || u.username).join(", ")}` : "",
    ].filter(Boolean).join("; "),
    at: new Date(),
    by: auth.session.fullName,
  });

  return NextResponse.json({ data: { sent: recipients.length - failed.length, total: recipients.length, failed: failed.length } });
}
