import { escapeRegex } from "@/lib/contract-query";

/** Filter Mongo daftar katalog_produk dari query string; dipakai daftar produk dan publikasi massal. */
export function buildCatalogQuery(searchParams: URLSearchParams) {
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
  const status = searchParams.get("status"); // "all" | "draft" | "published" | null

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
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

  return query;
}

/** Filter yang boleh dikirim halaman kelola untuk memublikasikan semua draf yang cocok. */
const BULK_FILTER_KEYS = ["search", "kategori", "merek", "minHarga", "maxHarga", "minTkdn"] as const;

/** Query draf yang cocok dengan filter halaman kelola; statusnya selalu dipaksa draf. */
export function draftQueryFromFilters(filters: Record<string, unknown>) {
  const params = new URLSearchParams({ status: "draft" });
  for (const key of BULK_FILTER_KEYS) {
    const value = filters[key];
    if (typeof value === "string" && value.trim()) params.set(key, value.trim());
  }
  return buildCatalogQuery(params);
}
