import type { Db } from "mongodb";

import { sendMail } from "@/lib/mailer";
import { newSphKey, sphDownloadUrl } from "@/lib/sph-download";
import { buildSphEmail, type SphEmailInput } from "@/lib/sph-email";
import { getStorage } from "@/lib/storage";

export const MAX_SPH_PDF_BYTES = 10 * 1024 * 1024;

export type SphRecipient = Record<string, unknown>;

export const withEmail = <T extends SphRecipient>(users: T[]) =>
  users.filter((u) => typeof u.email === "string" && u.email.includes("@"));

/** Kirim PDF SPH (terlampir + tautan unduh) ke penerima, lalu catat hasilnya di riwayat request. */
export async function sendSphEmail(
  db: Db,
  recipients: SphRecipient[],
  pdfFile: Blob,
  input: Omit<SphEmailInput, "downloadUrl" | "issuedAt">,
) {
  const { number, requestId, issuedBy } = input;
  const pdf = Buffer.from(await pdfFile.arrayBuffer());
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
  const mail = buildSphEmail({ ...input, issuedAt: new Date(), downloadUrl });
  const results = await Promise.allSettled(
    recipients.map((u) =>
      sendMail({ to: String(u.email), ...mail, attachments: [{ filename, content: pdf, contentType: "application/pdf" }] }),
    ),
  );
  const failed = recipients.filter((_, i) => results[i].status === "rejected");
  results.forEach((r) => r.status === "rejected" && console.error("Gagal mengirim email SPH", r.reason));
  const sent = recipients.length - failed.length;

  await db.collection("eproc_history").insertOne({
    requestId,
    action: [
      `Email SPH ${number} terkirim ke ${sent} dari ${recipients.length} penerima`,
      failed.length ? `gagal: ${failed.map((u) => u.fullName || u.username).join(", ")}` : "",
    ].filter(Boolean).join("; "),
    at: new Date(),
    by: issuedBy,
  });

  return { sent, total: recipients.length, failed: failed.length };
}
