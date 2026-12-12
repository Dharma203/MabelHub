/** Email pemberitahuan request e-procurement baru untuk Admin Specialist kategori terkait. */
import type { Db } from "mongodb";

import { isEprocEmailEnabled } from "@/lib/app-settings";
import { withKategori } from "@/lib/category-mapping";
import { fmtDate } from "@/lib/format-date";
import { sendMail } from "@/lib/mailer";
import { formatSegmen } from "@/lib/segmen";

export type EmailRequest = {
  requestId: string;
  requestor?: string;
  pemohon?: string;
  segmen?: string;
  lokasi?: string;
  deadlineUsulan?: string;
  tanggalSubmit?: string;
  items?: Array<{ merek?: string; subKategori?: string; qty?: number | string; paguPerItem?: number | string }>;
};

const escapeHtml = (value: string) =>
  value.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

const rupiah = (value: number) => (value > 0 ? `Rp ${value.toLocaleString("id-ID")}` : "-");

function submittedAt(iso: string | undefined): string {
  const date = new Date(iso ?? "");
  if (Number.isNaN(date.getTime())) return "-";
  const part = (options: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat("id-ID", { timeZone: "Asia/Jakarta", ...options }).format(date);
  const time = part({ hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).replace(".", ":");
  return `${part({ day: "numeric", month: "long", year: "numeric" })}, ${time} WIB`;
}

/** Tata letak mengikuti email Usulan Sales; memakai tabel dan style inline agar tampil benar di Gmail. */
export function buildNewRequestEmail(
  request: EmailRequest,
  items: NonNullable<EmailRequest["items"]>,
  appUrl: string,
) {
  const pemohon = request.pemohon || "-";
  const facts: [string, string][] = [
    ["No. Request", request.requestId],
    ["Pemohon (Entity)", pemohon],
    ["Segmen", request.segmen ? formatSegmen(request.segmen) : "-"],
    ["Requestor", request.requestor || "-"],
    ["Lokasi", request.lokasi || "-"],
    ["Deadline Usulan", request.deadlineUsulan ? fmtDate(request.deadlineUsulan) : "-"],
    ["Waktu Pengajuan", submittedAt(request.tanggalSubmit)],
  ];
  const rows = items.map((it) => {
    const qty = Number(it.qty) || 0;
    const pagu = Number(it.paguPerItem) || 0;
    return {
      name: it.merek || "-",
      category: it.subKategori || "",
      qty,
      pagu: rupiah(pagu),
      subtotal: rupiah(pagu * qty),
      amount: pagu * qty,
    };
  });
  const total = rupiah(rows.reduce((sum, r) => sum + r.amount, 0));
  // open=1: halaman detail langsung membuka request, sama seperti tombol Open di daftar.
  const url = appUrl
    ? `${appUrl.replace(/\/+$/, "")}/e-procurement-response/${encodeURIComponent(request.requestId)}?open=1`
    : "";
  const footer = "Email ini dikirim otomatis oleh Sistem E-Procurement MabelHub. Mohon tidak membalas email ini.";

  const text = [
    "NOTIFIKASI E-PROCUREMENT: PENGAJUAN BARU",
    "",
    ...facts.map(([label, value]) => `${label}: ${value}`),
    "",
    `Rincian produk (${rows.length} item):`,
    ...rows.map((r) => `- ${r.name}, qty ${r.qty}, pagu ${r.pagu}, subtotal ${r.subtotal}`),
    `Total Pagu: ${total}`,
    ...(url ? ["", `Lihat detail request: ${url}`] : []),
    "",
    footer,
  ].join("\n");

  const th = "padding:10px;font-size:11px;color:#6b7280;background:#f9fafb";
  const td = "padding:12px 10px;font-size:13px;border-bottom:1px solid #f3f4f6;vertical-align:middle";
  const html = `<div style="background:#f3f4f6;padding:16px;font-family:'Segoe UI',Arial,sans-serif;color:#111827">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:480px;margin:0 auto;background:#ffffff;border-radius:10px;overflow:hidden;border-collapse:separate">
<tr><td style="padding:20px 22px;background:#5b45e6;background:linear-gradient(135deg,#4f46e5,#7c3aed);color:#ffffff">
<div style="font-size:11px;font-weight:700;color:#e0e7ff">NOTIFIKASI E-PROCUREMENT</div>
<div style="font-size:18px;font-weight:700;margin:6px 0 10px">${escapeHtml(pemohon)}</div>
<span style="display:inline-block;background:#16a34a;border-radius:999px;padding:4px 10px;font-size:11px;font-weight:700">&#127381; PENGAJUAN BARU</span>
</td></tr>
<tr><td style="padding:22px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0">
${facts
  .map(
    ([label, value], i) =>
      `<tr><td style="padding:8px 0;font-size:12px;color:#6b7280;border-bottom:1px solid #f3f4f6">${label}</td><td align="right" style="padding:8px 0;font-size:${i === 0 ? "13px;font-weight:700" : "12px"};border-bottom:1px solid #f3f4f6">${escapeHtml(value)}</td></tr>`,
  )
  .join("\n")}
</table>
<div style="font-size:12px;font-weight:700;margin:22px 0 10px">RINCIAN PRODUK (${rows.length} ITEM)</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0">
<tr><th align="left" style="${th}">PRODUK</th><th align="center" style="${th}">QTY</th><th align="right" style="${th}">PAGU</th><th align="right" style="${th}">SUBTOTAL</th></tr>
${rows
  .map(
    (r) =>
      `<tr><td style="${td}">${escapeHtml(r.name)}${r.category ? `<br><span style="display:inline-block;margin-top:4px;background:#fef3c7;color:#92400e;border-radius:999px;padding:1px 8px;font-size:11px">${escapeHtml(r.category)}</span>` : ""}</td><td align="center" style="${td}">${r.qty}</td><td align="right" style="${td};color:#6b7280">${r.pagu}</td><td align="right" style="${td};font-weight:700">${r.subtotal}</td></tr>`,
  )
  .join("\n")}
</table>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin-top:14px;background:#eef2ff;border-radius:6px">
<tr><td style="padding:14px;font-size:13px;font-weight:700;color:#3730a3">Total Pagu</td><td align="right" style="padding:14px;font-size:16px;font-weight:700;color:#3730a3">${total}</td></tr>
</table>
${url ? `<div style="text-align:center;margin-top:22px"><a href="${escapeHtml(url)}" style="display:inline-block;background:#5b45e6;background:linear-gradient(135deg,#4f46e5,#7c3aed);color:#ffffff;padding:11px 22px;border-radius:6px;font-size:13px;font-weight:700;text-decoration:none">Lihat Detail Request &#8594;</a></div>` : ""}
</td></tr>
<tr><td align="center" style="padding:14px 22px;background:#f9fafb;font-size:11px;color:#9ca3af">${footer}</td></tr>
</table>
</div>`;

  return { subject: `New_E-Procurement: ${pemohon} (${request.requestId})`, text, html };
}

/** Tiap admin menerima satu email berisi hanya barang kategorinya. */
export async function notifyNewRequest(db: Db, request: EmailRequest): Promise<void> {
  if (!(await isEprocEmailEnabled(db))) return;

  const items = await withKategori(db, request.items ?? []);
  const groups = [...new Set(items.map((it) => it.kategori))].filter(Boolean);
  if (groups.length === 0) return;

  const admins = await db
    .collection("users")
    .find(
      { role: "ADMIN_SPECIALIST", isActive: { $ne: false }, specialistCategories: { $in: groups } },
      { projection: { _id: 0, fullName: 1, username: 1, email: 1, specialistCategories: 1 } },
    )
    .toArray();

  const recipients = admins.filter((a) => typeof a.email === "string" && a.email.includes("@"));
  if (recipients.length === 0) return;

  const results = await Promise.allSettled(
    recipients.map((admin) => {
      const own = items.filter((it) => (admin.specialistCategories as string[]).includes(it.kategori));
      return sendMail({
        to: String(admin.email),
        ...buildNewRequestEmail(request, own, process.env.APP_URL ?? ""),
      });
    }),
  );

  const failed = recipients.filter((_, i) => results[i].status === "rejected");
  results.forEach((r) => {
    if (r.status === "rejected") console.error("Gagal mengirim email request baru", r.reason);
  });
  await db.collection("eproc_history").insertOne({
    requestId: request.requestId,
    action: [
      `Email request baru terkirim ke ${recipients.length - failed.length} dari ${recipients.length} admin`,
      failed.length ? `gagal: ${failed.map((a) => a.fullName || a.username).join(", ")}` : "",
    ]
      .filter(Boolean)
      .join("; "),
    at: new Date(),
    by: "Sistem",
  });
}
