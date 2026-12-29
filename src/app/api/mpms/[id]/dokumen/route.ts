import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { ObjectId } from "mongodb";

import { assertRole } from "@/lib/auth-server";
import { detectScanType } from "@/lib/image-bytes";
import clientPromise, { getDbName } from "@/lib/mongodb";
import {
  MAX_SCAN_BYTES,
  PROCUREMENT_COLLECTION,
  PROCUREMENT_ROLES,
  applyAction,
  computeCosting,
  normalizeProcurement,
  type Procurement,
  type ScanFile,
} from "@/lib/procurement";
import { getStorage } from "@/lib/storage";

export const runtime = "nodejs";

type Context = { params: Promise<{ id: string }> };

const fail = (error: string, status: number) => NextResponse.json({ error }, { status });
const TOO_BIG = "Ukuran file scan maksimal 2 MB";

async function findProject(id: string) {
  if (!ObjectId.isValid(id)) return null;
  const col = (await clientPromise).db(getDbName()).collection<Procurement>(PROCUREMENT_COLLECTION);
  const doc = await col.findOne({ _id: new ObjectId(id) });
  return doc ? { col, current: normalizeProcurement(doc) } : null;
}

/** Hapus file yang tidak lagi dirujuk; kegagalannya tidak membatalkan perubahan data. */
async function removeFile(file: ScanFile | null | undefined) {
  if (!file) return;
  try {
    await getStorage().delete(file.key);
  } catch (e) {
    console.error("Gagal menghapus file scan", file.key, e);
  }
}

async function apply(id: string, body: Record<string, unknown>, by: string, upload?: { file: ScanFile; bytes: Buffer }) {
  const project = await findProject(id);
  if (!project) return fail("Pengadaan tidak ditemukan", 404);
  const { col, current } = project;
  const result = applyAction(current, body, { by, now: new Date(), newId: randomUUID, file: upload?.file });
  if (!result.ok) return fail(result.error, result.status);

  // Diunggah setelah validasi lolos, supaya input yang ditolak tidak meninggalkan file.
  if (upload) await getStorage().put(upload.file.key, upload.bytes, upload.file.contentType);
  const next: Procurement & { _id?: unknown } = { ...result.doc, version: current.version + 1 };
  delete next._id;
  const { matchedCount } = await col.updateOne({ _id: new ObjectId(id), version: current.version }, { $set: next });
  if (matchedCount === 0) {
    await removeFile(upload?.file);
    return fail("Data sudah diubah pengguna lain. Muat ulang lalu coba lagi", 409);
  }

  const kept = new Set(next.dokumen.map((d) => d.file?.key));
  for (const old of current.dokumen) if (old.file && !kept.has(old.file.key)) await removeFile(old.file);
  return NextResponse.json({ data: { ...next, _id: id, costing: computeCosting(next) } });
}

const actor = (session: { fullName?: string; username?: string }) => session.fullName || session.username || "Unknown";

/** Tambah atau ubah (bila ada `docId`) dokumen kontrak; `file` opsional. */
export async function POST(req: Request, { params }: Context) {
  const gate = assertRole(req, PROCUREMENT_ROLES);
  if (!gate.ok) return fail(gate.error, gate.status);
  if (Number(req.headers.get("content-length") ?? 0) > MAX_SCAN_BYTES + 64 * 1024) return fail(TOO_BIG, 413);

  try {
    const { id } = await params;
    const form = await req.formData().catch(() => null);
    if (!form) return fail("Data tidak valid", 400);
    const body: Record<string, unknown> = { action: "saveDokumen" };
    for (const name of ["docId", "jenis", "nomor", "dokumenFisik", "tanggalDiterima", "penanggungJawab", "catatan"]) {
      body[name] = form.get(name) ?? "";
    }

    let upload: { file: ScanFile; bytes: Buffer } | undefined;
    const file = form.get("file");
    if (file instanceof File && file.size > 0) {
      if (file.size > MAX_SCAN_BYTES) return fail(TOO_BIG, 413);
      const bytes = Buffer.from(await file.arrayBuffer());
      const type = detectScanType(bytes);
      if (!type) return fail("File scan harus PDF, JPG, PNG, atau WebP", 400);
      // Folder unggahan bersama milik e-procurement; nama acak, bukan nama kiriman klien.
      const key = `e-procurement/dokumen-kontrak/${randomUUID()}.${type.extension}`;
      upload = { file: { key, name: file.name.slice(0, 200), contentType: type.contentType, size: bytes.length }, bytes };
    }

    return await apply(id, body, actor(gate.session), upload);
  } catch (e) {
    console.error("Gagal menyimpan dokumen kontrak", e);
    return fail("Gagal menyimpan dokumen", 500);
  }
}

/** Buka file scan lewat URL sementara. */
export async function GET(req: Request, { params }: Context) {
  const gate = assertRole(req, PROCUREMENT_ROLES);
  if (!gate.ok) return fail(gate.error, gate.status);

  try {
    const { id } = await params;
    const docId = new URL(req.url).searchParams.get("docId");
    const file = (await findProject(id))?.current.dokumen.find((d) => d.docId === docId)?.file;
    if (!file) return fail("File scan tidak ditemukan", 404);
    const { url } = await getStorage().getSignedUrl(file.key);
    return NextResponse.redirect(new URL(url, req.url));
  } catch (e) {
    console.error("Gagal membuka file scan", e);
    return fail("Gagal membuka file scan", 500);
  }
}

export async function DELETE(req: Request, { params }: Context) {
  const gate = assertRole(req, PROCUREMENT_ROLES);
  if (!gate.ok) return fail(gate.error, gate.status);

  try {
    const { id } = await params;
    const docId = new URL(req.url).searchParams.get("docId") ?? "";
    return await apply(id, { action: "deleteDokumen", docId }, actor(gate.session));
  } catch (e) {
    console.error("Gagal menghapus dokumen kontrak", e);
    return fail("Gagal menghapus dokumen", 500);
  }
}
