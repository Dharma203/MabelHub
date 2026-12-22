import { NextResponse } from "next/server";
import { ObjectId } from "mongodb";
import clientPromise, { getDbName } from "@/lib/mongodb";
import { assertLoggedIn } from "@/lib/auth-server";
import { parseCatalogPhotoInputs } from "@/lib/katalog-photos";
import { resolveCatalogPhotos } from "@/lib/katalog-photo-store";
import { priceChangeEntry } from "@/lib/price-history";

export async function GET(
  _req: Request,
  ctx: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await ctx.params;
    const client = await clientPromise;
    const db = client.db(getDbName());
    const col = db.collection("katalog_produk");

    let product = null;
    if (ObjectId.isValid(id)) {
      product = await col.findOne({ _id: new ObjectId(id) });
    }

    if (!product) {
      // Also check if id is SKU or namaProduk slug
      product = await col.findOne({
        $or: [{ sku: id }, { namaProduk: new RegExp(`^${id}$`, "i") }],
      });
    }

    if (!product) {
      return NextResponse.json(
        { error: "Produk tidak ditemukan" },
        { status: 404 }
      );
    }

    return NextResponse.json({
      success: true,
      product: {
        ...product,
        _id: product._id.toString(),
      },
    });
  } catch (error) {
    console.error("[GET /api/katalog-produk/[id]] Error:", error);
    return NextResponse.json(
      { error: "Gagal mengambil data produk" },
      { status: 500 }
    );
  }
}

export async function PUT(
  req: Request,
  ctx: { params: Promise<{ id: string }> }
) {
  try {
    const auth = assertLoggedIn(req);
    if (!auth.ok) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }
    if (auth.session.role !== "SUPERADMIN" && auth.session.role !== "ADMIN") {
      return NextResponse.json(
        { error: "Hanya Admin dan Superadmin yang dapat mengubah produk" },
        { status: 403 }
      );
    }

    const { id } = await ctx.params;
    if (!ObjectId.isValid(id)) {
      return NextResponse.json({ error: "ID tidak valid" }, { status: 400 });
    }

    const client = await clientPromise;
    const db = client.db(getDbName());
    const col = db.collection("katalog_produk");

    const currentProduct = await col.findOne({ _id: new ObjectId(id) });
    if (!currentProduct) {
      return NextResponse.json(
        { error: "Produk tidak ditemukan" },
        { status: 404 }
      );
    }

    const body = await req.json();
    const updateData = { ...body };
    delete updateData._id;
    delete updateData.feeAdminPersen;
    delete updateData.feeAdminNominal;
    // Foto hanya berubah lewat `fotos`, supaya key storage tidak bisa diisi langsung dari klien.
    delete updateData.fotoUtama;
    delete updateData.fotoLainnya;
    delete updateData.fotoKeys;
    delete updateData.fotos;
    // Harga B2C hanya lewat /api/mpms/harga-b2c (role terbatas).
    delete updateData.hargaB2C;
    delete updateData.hargaB2CUpdatedAt;
    delete updateData.hargaB2CUpdatedBy;
    if (body.fotos !== undefined) {
      const inputs = parseCatalogPhotoInputs(body.fotos);
      if (!inputs.ok) return NextResponse.json({ error: inputs.error }, { status: 400 });
      const photos = await resolveCatalogPhotos(db, auth.session.userId, inputs.value, [
        currentProduct.fotoUtama,
        ...(currentProduct.fotoLainnya ?? []),
      ]);
      if (!photos.ok) return NextResponse.json({ error: photos.error }, { status: 400 });
      updateData.fotoUtama = photos.urls[0] ?? "";
      updateData.fotoLainnya = photos.urls.slice(1);
      updateData.fotoKeys = photos.fotoKeys;
    }
    updateData.updatedAt = new Date().toISOString();
    if (body.hargaPartner !== undefined) {
      updateData.hargaPartner = Number(body.hargaPartner) || 0;
    }

    // Kalkulasi otomatis harga modal, harga tayang, dan margin
    if (
      body.hargaProduk !== undefined ||
      body.hargaModal !== undefined
    ) {
      const finalHarga =
        body.hargaProduk !== undefined
          ? Number(body.hargaProduk) || 0
          : Number(currentProduct.hargaProduk) || 0;
      const finalModal =
        body.hargaModal !== undefined
          ? Number(body.hargaModal) || 0
          : Number(currentProduct.hargaModal) || 0;
      const labaKotor = finalHarga - finalModal;
      const labaBersih = labaKotor;
      const persenMargin =
        finalHarga > 0 ? Math.round((labaBersih / finalHarga) * 1000) / 10 : 0;

      updateData.hargaProduk = finalHarga;
      updateData.hargaModal = finalModal;
      updateData.labaKotor = labaKotor;
      updateData.labaBersih = labaBersih;
      updateData.persenMargin = persenMargin;
    }

    // Logika pencatatan log riwayat stok
    const existingLogs = Array.isArray(currentProduct.riwayatStok)
      ? [...currentProduct.riwayatStok]
      : [];

    // Jika ada aksi cepat penyesuaian stok (quick adjustment)
    if (body.quickAdjustmentStok !== undefined && typeof body.quickAdjustmentStok === "number") {
      const delta = body.quickAdjustmentStok;
      const oldStock = Number(currentProduct.jumlahStok) || 0;
      const newStock = Math.max(0, oldStock + delta);
      updateData.jumlahStok = newStock;

      const logItem = {
        id: `log_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        tanggal: new Date().toISOString(),
        tipe: delta > 0 ? "tambah" : "kurang",
        jumlahPerubahan: delta,
        stokSebelum: oldStock,
        stokSesudah: newStock,
        catatan: body.catatanPerubahanStok || (delta > 0 ? `Penambahan stok (+${delta})` : `Pengurangan stok (${delta})`),
        user: auth.session.fullName || auth.session.username || "Admin",
      };
      existingLogs.unshift(logItem);
      updateData.riwayatStok = existingLogs;
      delete updateData.quickAdjustmentStok;
      delete updateData.catatanPerubahanStok;
    } else if (body.jumlahStok !== undefined) {
      const newStock = Number(body.jumlahStok) || 0;
      const oldStock = Number(currentProduct.jumlahStok) || 0;
      const diff = newStock - oldStock;

      if (diff !== 0) {
        const logItem = {
          id: `log_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
          tanggal: new Date().toISOString(),
          tipe: diff > 0 ? "tambah" : "kurang",
          jumlahPerubahan: diff,
          stokSebelum: oldStock,
          stokSesudah: newStock,
          catatan: body.catatanPerubahanStok || (diff > 0 ? `Penambahan stok (+${diff})` : `Pengurangan stok (${diff})`),
          user: auth.session.fullName || auth.session.username || "Admin",
        };
        existingLogs.unshift(logItem);
        updateData.riwayatStok = existingLogs;
      }
      delete updateData.catatanPerubahanStok;
    }

    // Riwayat Harga Tayang/Partner: hanya dicatat saat nilainya benar-benar berubah.
    const now = new Date();
    const priceEntry = priceChangeEntry(
      { hargaProduk: currentProduct.hargaProduk, hargaPartner: currentProduct.hargaPartner },
      {
        hargaProduk: updateData.hargaProduk ?? currentProduct.hargaProduk,
        hargaPartner: updateData.hargaPartner ?? currentProduct.hargaPartner,
      },
      auth.session.fullName || auth.session.username || "Admin",
      now,
    );
    if (priceEntry) updateData.hargaUpdatedAt = now.toISOString();

    const result = await col.updateOne(
      { _id: new ObjectId(id) },
      priceEntry
        ? { $set: updateData, $push: { riwayatHarga: { $each: [priceEntry], $position: 0 } } as never }
        : { $set: updateData },
    );

    if (result.matchedCount === 0) {
      return NextResponse.json(
        { error: "Produk tidak ditemukan" },
        { status: 404 }
      );
    }

    return NextResponse.json({
      success: true,
      message: "Produk berhasil diperbarui",
    });
  } catch (error) {
    console.error("[PUT /api/katalog-produk/[id]] Error:", error);
    return NextResponse.json(
      { error: "Gagal memperbarui produk" },
      { status: 500 }
    );
  }
}

export const PATCH = PUT;

export async function DELETE(
  req: Request,
  ctx: { params: Promise<{ id: string }> }
) {
  try {
    const auth = assertLoggedIn(req);
    if (!auth.ok) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }
    if (auth.session.role !== "SUPERADMIN" && auth.session.role !== "ADMIN") {
      return NextResponse.json(
        { error: "Hanya Admin dan Superadmin yang dapat menghapus produk" },
        { status: 403 }
      );
    }

    const { id } = await ctx.params;
    if (!ObjectId.isValid(id)) {
      return NextResponse.json({ error: "ID tidak valid" }, { status: 400 });
    }

    const client = await clientPromise;
    const db = client.db(getDbName());
    const result = await db
      .collection("katalog_produk")
      .deleteOne({ _id: new ObjectId(id) });

    if (result.deletedCount === 0) {
      return NextResponse.json(
        { error: "Produk tidak ditemukan" },
        { status: 404 }
      );
    }

    return NextResponse.json({
      success: true,
      message: "Produk berhasil dihapus",
    });
  } catch (error) {
    console.error("[DELETE /api/katalog-produk/[id]] Error:", error);
    return NextResponse.json(
      { error: "Gagal menghapus produk" },
      { status: 500 }
    );
  }
}
