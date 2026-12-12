import { NextResponse } from "next/server";

import { toObjectId } from "@/lib/api-helpers";
import { isEprocEmailEnabled, setEprocEmailEnabled } from "@/lib/app-settings";
import { assertSuperadmin } from "@/lib/auth-server";
import { isMailConfigured, sendMail } from "@/lib/mailer";
import clientPromise, { getDbName } from "@/lib/mongodb";

export const runtime = "nodejs";

const NOT_CONFIGURED = "SMTP belum dikonfigurasi di server.";

export async function GET(req: Request) {
  const auth = assertSuperadmin(req);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });

  try {
    const db = (await clientPromise).db(getDbName());
    return NextResponse.json({
      data: {
        enabled: await isEprocEmailEnabled(db),
        configured: isMailConfigured(),
        sender: process.env.SMTP_USER ?? "",
      },
    });
  } catch (e) {
    console.error("Gagal memuat pengaturan email", e);
    return NextResponse.json({ error: "Gagal memuat pengaturan email" }, { status: 500 });
  }
}

export async function PUT(req: Request) {
  const auth = assertSuperadmin(req);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });

  const body = (await req.json().catch(() => null)) as { enabled?: unknown } | null;
  const enabled = body?.enabled;
  if (typeof enabled !== "boolean") {
    return NextResponse.json({ error: "Nilai aktif/nonaktif wajib diisi" }, { status: 400 });
  }
  if (enabled && !isMailConfigured()) return NextResponse.json({ error: NOT_CONFIGURED }, { status: 409 });

  try {
    const db = (await clientPromise).db(getDbName());
    await setEprocEmailEnabled(db, enabled, auth.session.fullName);
    return NextResponse.json({ data: { enabled } });
  } catch (e) {
    console.error("Gagal menyimpan pengaturan email", e);
    return NextResponse.json({ error: "Gagal menyimpan pengaturan email" }, { status: 500 });
  }
}

/** Kirim email tes ke alamat Superadmin yang sedang login. */
export async function POST(req: Request) {
  const auth = assertSuperadmin(req);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
  if (!isMailConfigured()) return NextResponse.json({ error: NOT_CONFIGURED }, { status: 409 });

  try {
    const db = (await clientPromise).db(getDbName());
    const _id = toObjectId(auth.session.userId);
    const user = _id ? await db.collection("users").findOne({ _id }, { projection: { _id: 0, email: 1 } }) : null;
    const to = String(user?.email ?? "");
    if (!to.includes("@")) {
      return NextResponse.json({ error: "Akun Anda belum punya alamat email" }, { status: 400 });
    }
    const message = "Ini email tes dari MabelHub. Pengaturan SMTP sudah benar.";
    await sendMail({ to, subject: "Email tes MabelHub", text: message, html: `<p>${message}</p>` });
    return NextResponse.json({ data: { to } });
  } catch (e) {
    console.error("Gagal mengirim email tes", e);
    return NextResponse.json(
      { error: "Gagal mengirim email tes. Periksa host, port, alamat, dan password SMTP." },
      { status: 500 },
    );
  }
}
