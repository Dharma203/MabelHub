import { NextResponse } from "next/server";
import { readFile } from "fs/promises";
import path from "path";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const IMAGE_TYPES: Record<string, string> = {
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".webp": "image/webp",
};

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ filename: string }> },
) {
  const { filename } = await params;
  const extension = path.extname(filename).toLowerCase();
  const contentType = IMAGE_TYPES[extension];
  if (
    !contentType ||
    !/^[a-z0-9_-]+\.(?:jpe?g|png|webp)$/i.test(filename)
  ) {
    return new NextResponse("Not found", { status: 404 });
  }

  try {
    const filePath = path.join(
      process.cwd(),
      "public",
      "uploads",
      "e-procurement",
      filename,
    );
    const file = await readFile(filePath);
    return new NextResponse(file, {
      headers: {
        "Content-Type": contentType,
        "Content-Disposition": "inline",
        "Cache-Control": "private, max-age=31536000, immutable",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      return new NextResponse("Not found", { status: 404 });
    }
    throw error;
  }
}
