import { NextResponse } from "next/server";

import { assertLoggedIn } from "@/lib/auth-server";
import { isStorageUrl } from "@/lib/storage-url";

export const runtime = "nodejs";

const fail = (error: string, status: number) => NextResponse.json({ error }, { status });

/** Ambil foto dari storage lalu kirim sebagai lampiran: browser menyimpannya langsung, tanpa CORS dan tanpa tab baru. */
export async function GET(req: Request) {
  const auth = assertLoggedIn(req);
  if (!auth.ok) return fail(auth.error, auth.status);

  const raw = new URL(req.url).searchParams.get("url") ?? "";
  // Alamat API sendiri (penyaji foto yang me-redirect ke storage) memakai sesi pengguna; selain itu hanya host storage.
  const own = raw.startsWith("/api/") ? new URL(raw, req.url) : null;
  if (own ? !own.pathname.startsWith("/api/") : !isStorageUrl(raw)) return fail("Alamat foto tidak dikenali", 400);

  try {
    const res = await fetch(own ?? raw, { cache: "no-store", headers: own ? { cookie: req.headers.get("cookie") ?? "" } : undefined });
    if (!res.ok) return fail("Foto tidak dapat diambil", 502);
    return new NextResponse(res.body, {
      headers: {
        "Content-Type": res.headers.get("content-type") ?? "application/octet-stream",
        "Content-Disposition": "attachment",
        "Cache-Control": "private, no-store",
      },
    });
  } catch {
    return fail("Foto tidak dapat diambil", 502);
  }
}
