import { NextResponse } from "next/server";
import clientPromise, { getDbName } from "@/lib/mongodb";
import { assertLoggedIn } from "@/lib/auth-server";
import { importKatalogItems } from "@/lib/katalog-import";

export const maxDuration = 300;

export async function POST(req: Request) {
  try {
    const auth = assertLoggedIn(req);
    if (!auth.ok) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }
    if (auth.session.role !== "SUPERADMIN" && auth.session.role !== "ADMIN") {
      return NextResponse.json(
        { error: "Hanya Admin dan Superadmin yang dapat mengimpor produk" },
        { status: 403 }
      );
    }

    const body = await req.json();
    const items = body.items;

    if (!Array.isArray(items) || items.length === 0) {
      return NextResponse.json(
        { error: "Daftar produk yang akan diimpor tidak boleh kosong" },
        { status: 400 }
      );
    }

    if (items.length > 500) {
      return NextResponse.json(
        { error: "Maksimal 500 produk per proses impor" },
        { status: 400 }
      );
    }

    const userName = auth.session.fullName || auth.session.username || "Admin";
    const client = await clientPromise;
    const db = client.db(getDbName());
    const { count, fotoGagal } = await importKatalogItems(db, items, userName);

    return NextResponse.json(
      {
        success: true,
        count,
        fotoGagal,
        message: `Berhasil mengimpor ${count} produk ke katalog.`,
      },
      { status: 201 }
    );
  } catch (error) {
    console.error("[POST /api/katalog-produk/import] Error:", error);
    return NextResponse.json(
      { error: "Gagal memproses impor produk" },
      { status: 500 }
    );
  }
}

