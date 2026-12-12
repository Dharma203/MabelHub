import { readFile } from "node:fs/promises";
import path from "node:path";
import { NextResponse } from "next/server";

import { assertRole } from "@/lib/auth-server";
import { QUOTATION_COMPANIES } from "@/lib/quotation";
import { PROPOSAL_ROLES } from "@/lib/sales-proposal";

/** Gambar tanda tangan + stempel sengaja di luar `public/`: hanya role pembuat surat yang bisa mengambilnya. */
export async function GET(
  req: Request,
  { params }: { params: Promise<{ company: string }> },
) {
  const auth = assertRole(req, PROPOSAL_ROLES);
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const { company } = await params;
  const match = QUOTATION_COMPANIES.find((c) => c.key === company);
  if (!match) {
    return NextResponse.json({ error: "Penyedia tidak dikenal" }, { status: 404 });
  }

  try {
    const file = await readFile(path.join(process.cwd(), "private", "ttd", `${match.key}.png`));
    return new NextResponse(new Uint8Array(file), {
      headers: { "Content-Type": "image/png", "Cache-Control": "no-store" },
    });
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === "ENOENT") {
      return NextResponse.json({ error: "Tanda tangan belum tersedia" }, { status: 404 });
    }
    console.error("Gagal membaca tanda tangan", e);
    return NextResponse.json({ error: "Gagal membaca tanda tangan" }, { status: 500 });
  }
}
