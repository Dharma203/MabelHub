import { randomBytes } from "crypto";
import { mkdir, writeFile } from "fs/promises";
import path from "path";

const DATA_IMAGE_PATTERN =
  /^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/]+={0,2})$/;

function safeSegment(value: string) {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "photo";
}

export async function persistBrandPhotos(
  photos: Record<string, string>,
  requestId: string,
) {
  const uploadsDir = path.join(
    process.cwd(),
    "public",
    "uploads",
    "e-procurement",
  );
  await mkdir(uploadsDir, { recursive: true });

  const saved: Record<string, string> = {};
  for (const [brand, value] of Object.entries(photos)) {
    const match = DATA_IMAGE_PATTERN.exec(value);
    if (!match) {
      saved[brand] = value;
      continue;
    }

    const extension = match[1] === "jpeg" ? "jpg" : match[1];
    const filename = `${safeSegment(requestId)}-${safeSegment(brand)}-${Date.now()}-${randomBytes(4).toString("hex")}.${extension}`;
    await writeFile(
      path.join(uploadsDir, filename),
      Buffer.from(match[2], "base64"),
      { flag: "wx" },
    );
    saved[brand] = `/api/uploads/e-procurement/${filename}`;
  }
  return saved;
}
