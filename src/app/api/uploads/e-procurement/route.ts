import { NextResponse } from "next/server";
import { assertRole } from "@/lib/auth-server";
import { MAX_BRAND_PHOTO_BYTES } from "@/lib/eproc-product-fields";
import { newPhotoKeys, signUpload } from "@/lib/eproc-photos";
import { detectImageType } from "@/lib/image-bytes";
import { getStorage } from "@/lib/storage";

export const runtime = "nodejs";

const MAX_THUMB_BYTES = 200 * 1024;

const fail = (error: string, status: number) => NextResponse.json({ error }, { status });

/** Unggah satu foto merek beserta thumbnail-nya (sudah dikompres di browser). */
export async function POST(req: Request) {
  // Sama dengan role yang boleh membuat request.
  const auth = assertRole(req, [
    "SALES",
    "LEADER_SALES", "LEADER_SPECIALIST",
    "SUPERADMIN",
    "ADMIN",
    "ADMIN_SPECIALIST",
    "ADMIN_SALES",
  ]);
  if (!auth.ok) return fail(auth.error, auth.status);

  const limit = MAX_BRAND_PHOTO_BYTES + MAX_THUMB_BYTES;
  if (Number(req.headers.get("content-length") ?? 0) > limit + 4096) {
    return fail("Ukuran foto maksimal 2 MB", 413);
  }

  const form = await req.formData().catch(() => null);
  const foto = form?.get("foto");
  const thumb = form?.get("thumb");
  if (!(foto instanceof Blob) || !(thumb instanceof Blob)) {
    return fail("Foto dan thumbnail wajib dikirim", 400);
  }
  if (foto.size > MAX_BRAND_PHOTO_BYTES || thumb.size > MAX_THUMB_BYTES) {
    return fail("Ukuran foto maksimal 2 MB", 413);
  }

  const fotoBytes = Buffer.from(await foto.arrayBuffer());
  const thumbBytes = Buffer.from(await thumb.arrayBuffer());
  const fotoType = detectImageType(fotoBytes);
  const thumbType = detectImageType(thumbBytes);
  if (!fotoType || !thumbType) return fail("File bukan gambar WebP atau JPG", 400);

  const keys = newPhotoKeys(fotoType, thumbType);
  try {
    const storage = getStorage();
    await storage.put(keys.fotoKey, fotoBytes, fotoType.contentType);
    await storage.put(keys.thumbKey, thumbBytes, thumbType.contentType);
  } catch (error) {
    console.error("Gagal menyimpan foto:", error instanceof Error ? error.message : error);
    return fail("Gagal menyimpan foto, coba lagi", 502);
  }

  return NextResponse.json(
    { data: { ...keys, token: signUpload(keys, auth.session.userId) } },
    { status: 201 },
  );
}
