import { verifySphLink } from "@/lib/sph-download";
import { getStorage } from "@/lib/storage";

export const runtime = "nodejs";

const fail = (error: string, status: number) => Response.json({ error }, { status });

/** Unduh PDF SPH dari tautan bertanda tangan di email (publik di middleware; keabsahan dicek di sini). */
export async function GET(req: Request) {
  const q = new URL(req.url).searchParams;
  const key = q.get("k") ?? "";
  if (!verifySphLink(key, Number(q.get("e")), q.get("s") ?? "")) return fail("Tautan tidak valid atau sudah kedaluwarsa", 403);

  const { url } = await getStorage().getSignedUrl(key);
  const upstream = await fetch(new URL(url, req.url));
  if (!upstream.ok) return fail("File SPH tidak ditemukan", 404);

  const name = (q.get("n") || "SPH.pdf").replace(/[\\/:*?"<>|\r\n]/g, "-");
  return new Response(upstream.body, {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="${name}"; filename*=UTF-8''${encodeURIComponent(name)}`,
      "Cache-Control": "private, no-store",
    },
  });
}
