import { NextResponse } from "next/server";
import { ObjectId } from "mongodb";

import { assertRole } from "@/lib/auth-server";
import { B2C_ROLES, parseB2cPrice } from "@/lib/harga-b2c";
import clientPromise, { getDbName } from "@/lib/mongodb";

const COLLECTION = "katalog_produk";
const MAX_PAGE_SIZE = 50;
const PROJECTION = {
  _id: 1,
  namaProduk: 1,
  kategori: 1,
  subKategori: 1,
  merek: 1,
  hargaProduk: 1,
  hargaPartner: 1,
  hargaB2C: 1,
  hargaB2CUpdatedAt: 1,
  hargaB2CUpdatedBy: 1,
  statusDraf: 1,
};

const fail = (error: string, status: number) => NextResponse.json({ error }, { status });
const escapeRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Daftar produk katalog beserta Harga B2C-nya. */
export async function GET(req: Request) {
  const auth = assertRole(req, B2C_ROLES);
  if (!auth.ok) return fail(auth.error, auth.status);
  try {
    const { searchParams } = new URL(req.url);
    const search = (searchParams.get("search") ?? "").trim();
    const kategori = (searchParams.get("kategori") ?? "").trim();
    const page = Math.max(1, Number(searchParams.get("page")) || 1);
    const pageSize = Math.min(MAX_PAGE_SIZE, Math.max(1, Number(searchParams.get("pageSize")) || 25));

    const filter: Record<string, unknown> = {};
    if (kategori) filter.kategori = kategori;
    if (search) {
      const rx = { $regex: escapeRegex(search), $options: "i" };
      filter.$or = [{ namaProduk: rx }, { merek: rx }, { subKategori: rx }];
    }

    const col = (await clientPromise).db(getDbName()).collection(COLLECTION);
    const [total, docs] = await Promise.all([
      col.countDocuments(filter),
      col
        .find(filter, { projection: PROJECTION })
        .sort({ namaProduk: 1, _id: 1 })
        .skip((page - 1) * pageSize)
        .limit(pageSize)
        .toArray(),
    ]);
    const data = docs.map(({ _id, ...rest }) => ({ id: String(_id), ...rest }));
    return NextResponse.json({ data, pagination: { page, pageSize, total, totalPages: Math.max(1, Math.ceil(total / pageSize)) } });
  } catch (error) {
    console.error("GET /api/harga-b2c", error);
    return fail("Gagal memuat produk katalog", 500);
  }
}

/** Mengisi atau menghapus Harga B2C satu produk. */
export async function PATCH(req: Request) {
  const auth = assertRole(req, B2C_ROLES);
  if (!auth.ok) return fail(auth.error, auth.status);
  try {
    const body = (await req.json().catch(() => ({}))) as { id?: unknown; hargaB2C?: unknown };
    const id = typeof body.id === "string" ? body.id : "";
    if (!ObjectId.isValid(id)) return fail("ID produk tidak valid", 400);
    const price = parseB2cPrice(body.hargaB2C);
    if (!price.ok) return fail(price.error, 400);

    const col = (await clientPromise).db(getDbName()).collection(COLLECTION);
    const now = new Date().toISOString();
    const update =
      price.value === null
        ? { $unset: { hargaB2C: "", hargaB2CUpdatedAt: "", hargaB2CUpdatedBy: "" } }
        : { $set: { hargaB2C: price.value, hargaB2CUpdatedAt: now, hargaB2CUpdatedBy: auth.session.fullName || auth.session.username || "-" } };
    const result = await col.updateOne({ _id: new ObjectId(id) }, update);
    if (result.matchedCount === 0) return fail("Produk tidak ditemukan", 404);
    return NextResponse.json({ ok: true, hargaB2C: price.value });
  } catch (error) {
    console.error("PATCH /api/harga-b2c", error);
    return fail("Gagal menyimpan Harga B2C", 500);
  }
}
