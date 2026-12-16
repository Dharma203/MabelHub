import { ObjectId } from "mongodb";

import { assertSuperadmin } from "@/lib/auth-server";
import clientPromise, { getDbName } from "@/lib/mongodb";
import { TTD_COLLECTION, type TtdDoc } from "@/lib/ttd";
import { streamTtdImage } from "@/lib/ttd-image";

export const runtime = "nodejs";

/** Pratinjau gambar TTD di halaman Manajemen TTD. */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const gate = assertSuperadmin(req);
  if (!gate.ok) return Response.json({ error: gate.error }, { status: gate.status });
  const { id } = await params;
  if (!ObjectId.isValid(id)) return Response.json({ error: "ID tidak valid" }, { status: 400 });
  const db = (await clientPromise).db(getDbName());
  const doc = await db.collection<TtdDoc>(TTD_COLLECTION).findOne({ _id: new ObjectId(id) } as never);
  if (!doc) return Response.json({ error: "Data TTD tidak ditemukan" }, { status: 404 });
  return streamTtdImage(doc.fotoKey, doc.contentType, req.url);
}
