import { NextResponse } from "next/server";
import { ObjectId } from "mongodb";
import { escapeRegex } from "@/lib/contract-query";
import clientPromise, { getDbName } from "@/lib/mongodb";
import { assertLoggedIn } from "@/lib/auth-server";
import { parseCatalogPhotoInputs } from "@/lib/katalog-photos";
import { resolveCatalogPhotos } from "@/lib/katalog-photo-store";

export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const search = searchParams.get("search") || "";
    const kategori = searchParams.get("kategori") || "";
    const merek = searchParams.get("merek") || "";
    const subKategori = searchParams.get("subKategori") || "";
    const jenisProduk = searchParams.get("jenisProduk") || "";
    const labelProduk = searchParams.get("labelProduk") || "";
    const jenisPenyedia = searchParams.get("jenisPenyedia") || "";
    const lokasi = searchParams.get("lokasi") || "";
    const minTkdn = parseFloat(searchParams.get("minTkdn") || "0");
    const minHarga = parseFloat(searchParams.get("minHarga") || "0");
    const maxHarga = parseFloat(searchParams.get("maxHarga") || "0");
    const sort = searchParams.get("sort") || "paling_sesuai";
    const status = searchParams.get("status"); // "all" | "draft" | "published" | null
    const page = parseInt(searchParams.get("page") || "1", 10);
    const limit = parseInt(searchParams.get("limit") || "12", 10);

    const client = await clientPromise;
    const db = client.db(getDbName());
    const col = db.collection("katalog_produk");

    const query: Record<string, any> = {};

    // Status filter:
    // If status is "draft", show only drafts
    // If status is "published", show only published
    // If status is "all", show everything
    // Default (e.g. from public catalog): only show published products
    if (status === "draft") {
      query.statusDraf = true;
    } else if (status === "published") {
      query.statusDraf = { $ne: true };
    } else if (status !== "all") {
      // Default behavior: public catalog only shows published items
      query.statusDraf = { $ne: true };
    }

    if (search.trim()) {
      query.$or = [
        { namaProduk: { $regex: escapeRegex(search.trim()), $options: "i" } },
        { sku: { $regex: escapeRegex(search.trim()), $options: "i" } },
        { merek: { $regex: escapeRegex(search.trim()), $options: "i" } },
        { kategori: { $regex: escapeRegex(search.trim()), $options: "i" } },
        { namaPenyedia: { $regex: escapeRegex(search.trim()), $options: "i" } },
        { deskripsi: { $regex: escapeRegex(search.trim()), $options: "i" } },
      ];
    }

    if (kategori && kategori !== "all") {
      query.kategori = { $regex: escapeRegex(kategori), $options: "i" };
    }

    const excludeKategori = searchParams.get("excludeKategori") || "";
    if (excludeKategori && !query.kategori) {
      query.kategori = { $ne: excludeKategori };
    }

    const penyedia = searchParams.get("penyedia") || "";
    if (penyedia) {
      query.namaPenyedia = { $regex: escapeRegex(penyedia.trim()), $options: "i" };
    }

    if (merek && merek !== "all") {
      query.merek = { $regex: `^${escapeRegex(merek.trim())}$`, $options: "i" };
    }

    if (jenisProduk) {
      query.jenisProduk = jenisProduk;
    }

    if (labelProduk) {
      query.jenisLabel = labelProduk;
    }

    if (jenisPenyedia) {
      query.jenisPenyedia = jenisPenyedia;
    }

    if (lokasi) {
      query.lokasiPenyedia = { $regex: lokasi, $options: "i" };
    }

    if (minTkdn > 0) {
      query.tkdnBmp = { $gte: minTkdn };
    }

    if (subKategori && subKategori !== "all") {
      query.subKategori = { $regex: `^${escapeRegex(subKategori.trim())}$`, $options: "i" };
    }

    if (minHarga > 0 || maxHarga > 0) {
      query.hargaProduk = {};
      if (minHarga > 0) query.hargaProduk.$gte = minHarga;
      if (maxHarga > 0) query.hargaProduk.$lte = maxHarga;
    }

    let sortOptions: Record<string, 1 | -1> = { _id: -1 };
    if (sort === "harga_asc") sortOptions = { hargaProduk: 1 };
    else if (sort === "harga_desc") sortOptions = { hargaProduk: -1 };
    else if (sort === "terbaru") sortOptions = { createdAt: -1 };
    else if (sort === "terlama") sortOptions = { createdAt: 1 };
    else if (sort === "nama_asc") sortOptions = { namaProduk: 1 };
    else if (sort === "tkdn_desc") sortOptions = { tkdnBmp: -1 };

    const isExport = searchParams.get("export") === "true";
    const skip = isExport ? 0 : (page - 1) * limit;
    const [items, filteredTotal, totalDraft, totalPublished, totalAll, rawBrands] = await Promise.all([
      isExport
        ? col.find(query).sort(sortOptions).toArray()
        : col.find(query).sort(sortOptions).skip(skip).limit(limit).toArray(),
      col.countDocuments(query),
      col.countDocuments({ statusDraf: true }),
      col.countDocuments({ statusDraf: { $ne: true } }),
      col.countDocuments({}),
      col.distinct("merek"),
    ]);

    const formattedItems = items.map((doc) => ({
      ...doc,
      _id: doc._id.toString(),
    }));

    const availableBrands = Array.isArray(rawBrands)
      ? rawBrands
          .filter((b) => Boolean(b) && typeof b === "string" && b.trim() !== "" && b.trim() !== "-")
          .map((b) => b.trim())
          .filter((b, idx, self) => self.indexOf(b) === idx)
          .sort((a, b) => a.localeCompare(b))
      : [];

    return NextResponse.json({
      success: true,
      items: formattedItems,
      total: filteredTotal,
      counts: {
        all: totalAll,
        draft: totalDraft,
        published: totalPublished,
      },
      availableBrands,
      page,
      limit,
      totalPages: Math.ceil(filteredTotal / limit) || 1,
    });
  } catch (error) {
    console.error("[GET /api/katalog-produk] Error:", error);
    return NextResponse.json(
      { error: "Gagal mengambil data produk" },
      { status: 500 }
    );
  }
}

export async function POST(req: Request) {
  try {
    const auth = assertLoggedIn(req);
    if (!auth.ok) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }
    if (auth.session.role !== "SUPERADMIN" && auth.session.role !== "ADMIN") {
      return NextResponse.json(
        { error: "Hanya Admin dan Superadmin yang dapat menambahkan produk" },
        { status: 403 }
      );
    }

    const body = await req.json();

    if (!body.namaProduk || !body.kategori) {
      return NextResponse.json(
        { error: "Nama Produk dan Kategori wajib diisi" },
        { status: 400 }
      );
    }

    const photoInputs = parseCatalogPhotoInputs(body.fotos ?? []);
    if (!photoInputs.ok) return NextResponse.json({ error: photoInputs.error }, { status: 400 });
    const client = await clientPromise;
    const db = client.db(getDbName());
    const photos = await resolveCatalogPhotos(db, auth.session.userId, photoInputs.value);
    if (!photos.ok) return NextResponse.json({ error: photos.error }, { status: 400 });

    const harga = Number(body.hargaProduk) || 0;
    const hargaModal = Number(body.hargaModal) || 0;
    const labaKotor = harga - hargaModal;
    const labaBersih = labaKotor;
    const persenMargin = harga > 0 ? Math.round((labaBersih / harga) * 1000) / 10 : 0;

    const persenPajak = Number(body.persenPajak) || 0;
    const hargaSetelahPajak =
      body.hargaSetelahPajak !== undefined
        ? Number(body.hargaSetelahPajak)
        : Math.round(harga + (harga * persenPajak) / 100);

    const jumlahStokAwal = Number(body.jumlahStok) || 0;
    const tanggalMasuk = body.tanggalMasukKatalog || new Date().toISOString().split("T")[0];
    const initialLog = [
      {
        id: `log_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        tanggal: new Date().toISOString(),
        tipe: "awal",
        jumlahPerubahan: jumlahStokAwal,
        stokSebelum: 0,
        stokSesudah: jumlahStokAwal,
        catatan: body.catatanPerubahanStok || "Stok awal produk didaftarkan ke katalog",
        user: auth.session.fullName || auth.session.username || "Admin",
      },
    ];

    const newProduct = {
      namaProduk: body.namaProduk,
      kategori: body.kategori || "Umum",
      subKategori: body.subKategori || "",
      merek: body.merek || "Tanpa Merek",
      jenisProduk: body.jenisProduk || "Barang",
      statusPreOrder: body.isPreOrder ? `Pre Order ${body.durasiPreOrder || 30} Hari` : "Ready Stock",
      isPreOrder: Boolean(body.isPreOrder),
      durasiPreOrder: Number(body.durasiPreOrder) || 0,
      hargaProduk: harga,
      hargaModal,
      hargaPartner: Number(body.hargaPartner) || 0,
      linkMabel: String(body.linkMabel ?? "").trim(),
      linkArdit: String(body.linkArdit ?? "").trim(),
      linkMekar: String(body.linkMekar ?? "").trim(),
      labaKotor,
      labaBersih,
      persenMargin,
      pajak: body.pajak || "PPN",
      persenPajak,
      hargaSetelahPajak,
      minimumPembelian: Number(body.minimumPembelian) || 1,
      jumlahStok: jumlahStokAwal,
      satuanProduk: body.satuanProduk || "Unit",
      tanggalMasukKatalog: tanggalMasuk,
      riwayatStok: initialLog,
      terjual: 0,
      tkdnBmp: (Number(body.nilaiTkdn) || 0) + (Number(body.nilaiBmp) || 0) || Number(body.tkdnBmp) || 0,
      nilaiTkdn: Number(body.nilaiTkdn) || 0,
      nilaiBmp: Number(body.nilaiBmp) || 0,
      pemilikSertifikat: body.pemilikSertifikat || "-",
      jenisLabel: body.jenisLabel || "PDN",
      jenisPenyedia: body.jenisPenyedia || "UMKK",
      namaPenyedia: body.namaPenyedia || "MabelHub Store",
      namaPic: body.namaPic || body.namaPicPenyedia || "-",
      noHpPic: body.noHpPic || body.noHpPicPenyedia || "-",
      lokasiPenyedia: body.lokasiPenyedia || "-",
      dikirimDari: body.dikirimDari || body.lokasiPenyedia || "-",
      kodeKbki: body.kodeKbki || "-",
      sku: body.sku || `MBL-${Date.now().toString().slice(-6)}`,
      spesifikasiProduk: body.spesifikasiProduk || body.namaProduk,
      garansi: body.garansi || "-",
      beratProduk: body.beratProduk || "-",
      dimensiProduk: body.dimensiProduk || "-",
      kelengkapanProduk: body.kelengkapanProduk || "-",
      deskripsi: body.deskripsi || "",
      fotoUtama:
        photos.urls[0] ||
        "https://images.unsplash.com/photo-1581291518857-4e27b48ff24e?w=800&auto=format&fit=crop&q=80",
      fotoLainnya: photos.urls.slice(1),
      fotoKeys: photos.fotoKeys,
      videoUrl: body.videoUrl || "",
      klasifikasiPdn: body.klasifikasiPdn || "Lokal",
      lokasiProduksi: body.lokasiProduksi || "Diproduksi di seluruh Indonesia",
      tenagaKerja: body.tenagaKerja || "Dibuat oleh seluruh tenaga kerja Indonesia di dalam negeri",
      bahanBaku: body.bahanBaku || "Seluruh bahan baku dalam negeri",
      sertifikatSni: body.sertifikatSni || "Tidak ada",
      nomorSni: body.nomorSni || "",
      varian: Array.isArray(body.varian) ? body.varian : [],
      hargaGrosir: Array.isArray(body.hargaGrosir) ? body.hargaGrosir : [],
      layananTambahan: Array.isArray(body.layananTambahan) ? body.layananTambahan : [],
      spesifikasiDetail: typeof body.spesifikasiDetail === "object" ? body.spesifikasiDetail : {},
      strukturHarga: body.strukturHarga || "Harga Satuan",
      sertifikatTelekomunikasi: body.sertifikatTelekomunikasi || "",
      ramahLingkungan: body.ramahLingkungan || "",
      statusDraf: Boolean(body.statusDraf),
      createdAt: new Date().toISOString(),
    };

    const result = await db.collection("katalog_produk").insertOne(newProduct);

    return NextResponse.json(
      {
        success: true,
        id: result.insertedId.toString(),
        message: "Produk berhasil ditambahkan ke katalog",
      },
      { status: 201 }
    );
  } catch (error) {
    console.error("[POST /api/katalog-produk] Error:", error);
    return NextResponse.json(
      { error: "Gagal menyimpan produk" },
      { status: 500 }
    );
  }
}
