import { readFile } from "fs/promises";
import { NextResponse } from "next/server";
import { detectImageType } from "@/lib/image-bytes";
import { localFilePath, verifyLocalSignature } from "@/lib/storage";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** "Signed URL" untuk STORAGE_DRIVER=local. Login sudah dijaga middleware. */
export async function GET(req: Request) {
  const query = new URL(req.url).searchParams;
  const key = query.get("key") ?? "";
  if (
    process.env.STORAGE_DRIVER !== "local" ||
    !verifyLocalSignature(key, Number(query.get("exp")), query.get("sig") ?? "")
  ) {
    return new NextResponse("Not found", { status: 404 });
  }

  const file = await readFile(localFilePath(key)).catch(() => null);
  const type = file && detectImageType(file);
  if (!file || !type) return new NextResponse("Not found", { status: 404 });
  return new NextResponse(file, {
    headers: {
      "Content-Type": type.contentType,
      "Cache-Control": "private, max-age=3600",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
