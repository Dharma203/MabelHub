/** Pengiriman email lewat SMTP (mailbox Hostinger). Hanya dipakai di server. */
import nodemailer from "nodemailer";

export type Mail = {
  to: string;
  subject: string;
  text: string;
  html: string;
  attachments?: { filename: string; content: Buffer; contentType: string }[];
};

export function isMailConfigured(): boolean {
  return !!(process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS);
}

export async function sendMail(mail: Mail): Promise<void> {
  if (!isMailConfigured()) throw new Error("SMTP belum dikonfigurasi");
  const port = Number(process.env.SMTP_PORT) || 465;
  const transport = nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port,
    secure: port === 465,
    auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS },
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 20_000,
  });
  await transport.sendMail({
    from: { name: process.env.SMTP_FROM_NAME || "MabelHub", address: process.env.SMTP_USER! },
    ...mail,
  });
}
