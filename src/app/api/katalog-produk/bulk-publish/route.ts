import { NextResponse } from "next/server";
import { ObjectId } from "mongodb";
import { assertLoggedIn } from "@/lib/auth-server";
import { draftQueryFromFilters } from "@/lib/katalog-query";
import clientPromise, { getDbName } from "@/lib/mongodb";

const MAX_IDS = 1000;

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

/** Ubah banyak produk dari draf ke aktif: `{ ids }` untuk pilihan, atau `{ all: true, filters }` untuk semua draf yang cocok. */
export async function POST(req: Request) {
  const auth = assertLoggedIn(req);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
  if (auth.session.role !== "SUPERADMIN" && auth.session.role !== "ADMIN") {
    return NextResponse.json({ error: "Hanya Admin dan Superadmin yang dapat memublikasikan produk" }, { status: 403 });
  }

  const body: unknown = await req.json().catch(() => null);
  if (!isRecord(body)) return NextResponse.json({ error: "Data tidak valid" }, { status: 400 });

  let query: Record<string, unknown>;
  if (body.all === true) {
    if (!isRecord(body.filters)) return NextResponse.json({ error: "Filter tidak valid" }, { status: 400 });
    query = draftQueryFromFilters(body.filters);
  } else {
    const ids = body.ids;
    if (!Array.isArray(ids) || ids.length === 0) {
      return NextResponse.json({ error: "Pilih minimal satu produk" }, { status: 400 });
    }
    if (ids.length > MAX_IDS) {
      return NextResponse.json({ error: `Maksimal ${MAX_IDS} produk per proses` }, { status: 400 });
    }
    if (!ids.every((id) => typeof id === "string" && ObjectId.isValid(id))) {
      return NextResponse.json({ error: "ID produk tidak valid" }, { status: 400 });
    }
    query = { _id: { $in: ids.map((id) => new ObjectId(id as string)) }, statusDraf: true };
  }

  try {
    const db = (await clientPromise).db(getDbName());
    const result = await db
      .collection("katalog_produk")
      .updateMany(query, { $set: { statusDraf: false, updatedAt: new Date().toISOString() } });
    return NextResponse.json({ success: true, count: result.modifiedCount });
  } catch (error) {
    console.error("[POST /api/katalog-produk/bulk-publish] Error:", error);
    return NextResponse.json({ error: "Gagal memublikasikan produk" }, { status: 500 });
  }
}
