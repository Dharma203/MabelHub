import type { Db } from "mongodb";
import { buildSpecDetail } from "@/lib/katalog-spec-parser";
import { PRODUCT_SPEC_REGISTRY, type SpecField } from "@/lib/katalog-specs";
import { importExternalPhoto, mapWithConcurrency, needsPhotoUpload } from "@/lib/katalog-photo-import";
import { toKey } from "@/lib/category-mapping";

const PHOTO_CONCURRENCY = 4;

/** Field spesifikasi sebuah sub kategori (informasi utama + lainnya); kosong bila tidak dikenal. */
function specFieldsOf(subKategori: string): SpecField[] {
  const key = toKey(subKategori);
  for (const cat of PRODUCT_SPEC_REGISTRY) {
    const sub = cat.subcategories.find((s) => toKey(s.name) === key);
    if (sub) return [...sub.informasiUtama, ...sub.informasiLainnya];
  }
  return [];
}

/**
 * Simpan item hasil parse Excel ke koleksi katalog_produk: foto tautan luar diunggah ke storage,
 * spesifikasi di-parse ke spesifikasiDetail. Dipakai API import dan skrip import massal.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function importKatalogItems(db: Db, items: any[], userName: string) {
    const todayStr = new Date().toISOString().split("T")[0];
    const nowIso = new Date().toISOString();

    // Foto tautan luar (mis. inaproc) diunggah dulu ke storage; gagal → placeholder lama.
    let fotoGagal = 0;
    const photos = await mapWithConcurrency(items, PHOTO_CONCURRENCY, async (item: any) => {
      if (!needsPhotoUpload(item?.fotoUtama)) return null;
      try {
        return await importExternalPhoto(item.fotoUtama);
      } catch (err) {
        fotoGagal++;
        console.warn("[import] foto gagal:", item.fotoUtama, err instanceof Error ? err.message : err);
        return null;
      }
    });

    const documentsToInsert = items.map((item: any, idx: number) => {
      const subKategori = String(item.subKategori || "").trim();
      const specText = String(item.spesifikasi || "").trim();
      const { detail: spesifikasiDetail } = buildSpecDetail(specText, specFieldsOf(subKategori));
      const photo = photos[idx];
      const harga = Number(item.hargaProduk) || 0;
      const persenPajak = Number(item.persenPajak) || 0;
      const hargaSetelahPajak =
        item.hargaSetelahPajak !== undefined
          ? Number(item.hargaSetelahPajak)
          : Math.round(harga + (harga * persenPajak) / 100);

      const jumlahStok = Math.max(0, Number(item.jumlahStok) || 0);
      const nilaiTkdn = Number(item.nilaiTkdn) || 0;
      const nilaiBmp = Number(item.nilaiBmp) || 0;

      const initialLog = [
        {
          id: `log_${Date.now()}_${Math.random().toString(36).slice(2, 7)}_${idx}`,
          tanggal: nowIso,
          tipe: "awal",
          jumlahPerubahan: jumlahStok,
          stokSebelum: 0,
          stokSesudah: jumlahStok,
          catatan: "Stok awal produk dari impor Excel",
          user: userName,
        },
      ];

      return {
        namaProduk: String(item.namaProduk || "").trim(),
        kategori: String(item.kategori || "Other Product").trim(),
        subKategori,
        merek: String(item.merek || "Tanpa Merek").trim(),
        jenisProduk: "Barang",
        statusPreOrder: "Ready Stock",
        isPreOrder: false,
        durasiPreOrder: 0,
        hargaProduk: harga,
        hargaPartner: Number(item.hargaPartner) || 0,
        linkMabel: String(item.linkMabel || "").trim(),
        linkArdit: String(item.linkArdit || "").trim(),
        linkMekar: String(item.linkMekar || "").trim(),
        linkBahteraArta: String(item.linkBahteraArta || "").trim(),
        linkBahteraEfisien: String(item.linkBahteraEfisien || "").trim(),
        pajak: "PPN",
        persenPajak,
        hargaSetelahPajak,
        minimumPembelian: 1,
        jumlahStok,
        satuanProduk: String(item.satuanProduk || "Unit").trim(),
        tanggalMasukKatalog: todayStr,
        riwayatStok: initialLog,
        terjual: 0,
        tkdnBmp: nilaiTkdn + nilaiBmp,
        nilaiTkdn,
        nilaiBmp,
        pemilikSertifikat: "-",
        jenisLabel: "PDN",
        jenisPenyedia: String(item.jenisPenyedia || "UMKK").trim(),
        namaPenyedia: String(item.namaPenyedia || "MabelHub Store").trim(),
        namaPic: String(item.namaPic || "-").trim(),
        noHpPic: String(item.noHpPic || "-").trim(),
        namaPicPenyedia: String(item.namaPic || "-").trim(),
        noHpPicPenyedia: String(item.noHpPic || "-").trim(),
        lokasiPenyedia: String(item.lokasiPenyedia || "DKI Jakarta").trim(),
        dikirimDari: String(item.dikirimDari || item.lokasiPenyedia || "DKI Jakarta").trim(),
        kodeKbki: String(item.kodeKbki || "-").trim(),
        sku: String(item.sku || `MBL-${Date.now().toString().slice(-6)}-${idx + 1}`).trim(),
        spesifikasiProduk: spesifikasiDetail.spesifikasiProduk || String(item.namaProduk || "").trim(),
        garansi: String(item.garansi || spesifikasiDetail.garansi || "-").trim(),
        beratProduk: String(item.beratProduk || "-").trim(),
        dimensiProduk: String(item.dimensiProduk || "-").trim(),
        kelengkapanProduk: String(item.kelengkapanProduk || spesifikasiDetail.kelengkapanProduk || "-").trim(),
        deskripsi: String(item.deskripsi || "").trim(),
        fotoUtama:
          photo?.url ||
          item.fotoUtama ||
          "https://images.unsplash.com/photo-1581291518857-4e27b48ff24e?w=800&auto=format&fit=crop&q=80",
        fotoLainnya: [],
        ...(photo ? { fotoKeys: [photo.keys] } : {}),
        videoUrl: "",
        klasifikasiPdn: "Lokal",
        lokasiProduksi: "Diproduksi di seluruh Indonesia",
        tenagaKerja: "Dibuat oleh seluruh tenaga kerja Indonesia di dalam negeri",
        bahanBaku: "Seluruh bahan baku dalam negeri",
        sertifikatSni: item.sertifikatSni || "Tidak ada",
        nomorSni: item.nomorSni || "",
        varian: [],
        hargaGrosir: [],
        layananTambahan: [],
        spesifikasiDetail,
        strukturHarga: spesifikasiDetail.strukturHarga || "Harga Satuan",
        sertifikatTelekomunikasi: spesifikasiDetail.sertifikatTelekomunikasi || "",
        ramahLingkungan: spesifikasiDetail.ramahLingkungan || "",
        statusDraf: Boolean(item.statusDraf),
        createdAt: nowIso,
      };
    });

    const result = await db.collection("katalog_produk").insertMany(documentsToInsert);
    return { count: result.insertedCount, fotoGagal };
}
