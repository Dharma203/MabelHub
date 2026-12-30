/** Email Surat Penawaran Harga (SPH) terbit. Tata letaknya sama dengan email e-procurement ke Admin Specialist (lib/eproc-email). */
import { fmtDate } from "@/lib/format-date";

const escapeHtml = (value: string) => value.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const rupiah = (value: number) => (value > 0 ? `Rp ${value.toLocaleString("id-ID")}` : "-");

export type SphEmailLine = { name: string; qty: number; price: number; subtotal: number };

export type SphEmailInput = {
  number: string;
  company: string;
  requestId: string;
  pemohon: string;
  issuedBy: string;
  issuedAt: Date;
  /** Semua barang di surat penyedia ini. */
  lines: SphEmailLine[];
  total: number;
  /** Tautan unduh PDF; tanpa ini tombol tidak tampil (PDF tetap terlampir). */
  downloadUrl?: string;
  /** SPH Mandiri (usulan Sales), bukan SPH dari request. */
  mandiri?: boolean;
};

export function buildSphEmail(input: SphEmailInput) {
  const pemohon = input.pemohon || "-";
  const facts: [string, string][] = [
    ["No. Surat", input.number],
    ["Penyedia", input.company],
    ["No. Request", input.requestId],
    ["Pemohon (Entity)", pemohon],
    ["Diterbitkan oleh", input.issuedBy || "-"],
    ["Tanggal Terbit", fmtDate(input.issuedAt.toISOString())],
  ];
  const kind = input.mandiri ? "SPH MANDIRI" : "SPH";
  const heading = input.mandiri ? "NOTIFIKASI SPH MANDIRI" : "NOTIFIKASI E-PROCUREMENT";
  const footer = "Email ini dikirim otomatis oleh Sistem E-Procurement MabelHub. Mohon tidak membalas email ini.";

  const text = [
    `${heading}: ${kind} TERBIT`,
    "",
    ...facts.map(([label, value]) => `${label}: ${value}`),
    "",
    `Rincian produk (${input.lines.length} item):`,
    ...input.lines.map((l) => `- ${l.name}, qty ${l.qty}, penawaran ${rupiah(l.price)}, subtotal ${rupiah(l.subtotal)}`),
    `Total Penawaran: ${rupiah(input.total)}`,
    ...(input.downloadUrl ? ["", `Download PDF: ${input.downloadUrl}`] : []),
    "",
    footer,
  ].join("\n");

  const th = "padding:10px;font-size:11px;color:#6b7280;background:#f9fafb";
  const td = "padding:12px 10px;font-size:13px;border-bottom:1px solid #f3f4f6;vertical-align:middle";
  const html = `<div style="background:#f3f4f6;padding:16px;font-family:'Segoe UI',Arial,sans-serif;color:#111827">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:480px;margin:0 auto;background:#ffffff;border-radius:10px;overflow:hidden;border-collapse:separate">
<tr><td style="padding:20px 22px;background:#5b45e6;background:linear-gradient(135deg,#4f46e5,#7c3aed);color:#ffffff">
<div style="font-size:11px;font-weight:700;color:#e0e7ff">${heading}</div>
<div style="font-size:18px;font-weight:700;margin:6px 0 10px">${escapeHtml(pemohon)}</div>
<span style="display:inline-block;background:#16a34a;border-radius:999px;padding:4px 10px;font-size:11px;font-weight:700">&#128196; ${kind} TERBIT</span>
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
<div style="font-size:12px;font-weight:700;margin:22px 0 10px">RINCIAN PRODUK (${input.lines.length} ITEM)</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0">
<tr><th align="left" style="${th}">PRODUK</th><th align="center" style="${th}">QTY</th><th align="right" style="${th}">PENAWARAN</th><th align="right" style="${th}">SUBTOTAL</th></tr>
${input.lines
  .map(
    (l) =>
      `<tr><td style="${td}">${escapeHtml(l.name)}</td><td align="center" style="${td}">${l.qty}</td><td align="right" style="${td};color:#6b7280">${rupiah(l.price)}</td><td align="right" style="${td};font-weight:700">${rupiah(l.subtotal)}</td></tr>`,
  )
  .join("\n")}
</table>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin-top:14px;background:#eef2ff;border-radius:6px">
<tr><td style="padding:14px;font-size:13px;font-weight:700;color:#3730a3">Total Penawaran</td><td align="right" style="padding:14px;font-size:16px;font-weight:700;color:#3730a3">${rupiah(input.total)}</td></tr>
</table>
${input.downloadUrl ? `<div style="text-align:center;margin-top:22px"><a href="${escapeHtml(input.downloadUrl)}" style="display:inline-block;background:#5b45e6;background:linear-gradient(135deg,#4f46e5,#7c3aed);color:#ffffff;padding:11px 22px;border-radius:6px;font-size:13px;font-weight:700;text-decoration:none">Download PDF &#8595;</a></div>` : ""}
</td></tr>
<tr><td align="center" style="padding:14px 22px;background:#f9fafb;font-size:11px;color:#9ca3af">${footer}</td></tr>
</table>
</div>`;

  return { subject: `${input.mandiri ? "SPH_Mandiri" : "SPH_E-Procurement"}: ${pemohon} (${input.number})`, text, html };
}
