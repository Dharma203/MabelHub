/**
 * Surat Penawaran Harga dari request e-procurement: satu surat per penyedia.
 * Murni (tanpa I/O) agar dipakai API, halaman, dan penyusun PDF.
 */
import { photoKeyOf } from "@/lib/eproc-product-fields";
import { computeFeeMargin, type CostItem } from "@/lib/fee-margin";

export type Signer = { name: string; title: string };

export type QuotationCompany = {
  key: "mabel" | "ardit" | "mekar" | "efisien" | "bahtera";
  /** Kode pada nomor surat. */
  code: string;
  name: string;
  kopPath: string;
  /** Gambar di folder public; surat tanpa footer/watermark bila tidak diisi. */
  footerPath?: string;
  watermarkPath?: string;
  /** Kalimat penutup khusus; default dipakai bila tidak diisi. */
  closing?: string;
  tableColor?: [number, number, number];
};

export const QUOTATION_COMPANIES: readonly QuotationCompany[] = [
  {
    key: "mabel",
    code: "MBL",
    name: "Mabel Solusi Mandiri",
    kopPath: "/images/kop/Mabel Solusi Mandiri.png",
  },
  {
    key: "ardit",
    code: "ARD",
    name: "Ardit Solusi Nusantara",
    kopPath: "/images/kop/Kop Ardit.png",
    tableColor: [76, 76, 76], // #4C4C4C
  },
  {
    key: "mekar",
    code: "MKM",
    name: "Mekar Kreasi Mandiri",
    kopPath: "/images/kop/Mekar Kreasi Mandiri.png",
    tableColor: [125, 110, 173], // #7D6EAD
  },
  // Harus di atas "bahtera": findQuotationCompany mencocokkan key pertama yang terkandung di nama.
  {
    key: "efisien",
    code: "BEF",
    name: "Bahtera Efisien",
    kopPath: "/images/kop/Bahtera Efisien.png",
  },
  {
    key: "bahtera",
    code: "BAN",
    name: "Bahtera Arta Niaga",
    kopPath: "/images/kop/Bahtera Arta Niaga.png",
    tableColor: [20, 77, 140], // #144D8C
  },
];

const DEFAULT_SIGNER_TITLE = "Account Manager";

export const QUOTATION_CITY = "Bandung";

export const QUOTATION_TERMS: readonly string[] = [
  "Penawaran berlaku 7 hari sejak tanggal penawaran",
  "Pembayaran 50% DP, 40% sebelum pengiriman, 10% setelah instalasi selesai",
  "Harga sudah termasuk ongkos kirim",
  "Harga sudah termasuk instalasi standar",
  "Harga sudah termasuk PPN",
  "Garansi produk 1 Tahun",
  "Free maintenance 1 Tahun",
  "Harga dan ketersediaan stok dapat berubah sewaktu-waktu",
];

/** Produk pengganti yang dipilih Leader untuk tampil di surat (lihat `alternativeLines`). */
export type QuotationAlt = CostItem & {
  namaProduk?: string;
  merek?: string;
  spesifikasi?: string;
  qty?: number | string;
  hargaTayang?: number | string;
  linkInaproc?: string;
  tayangInaprocAdmin?: string;
  vendorAdminItem?: string;
  hargaPenawaran?: number | string;
  realisasiPengajuan?: number | string;
  tampilkanSph?: boolean;
};

export type QuotationItem = CostItem & {
  id?: string;
  fotoId?: string;
  namaProduk?: string;
  produkAlternatif?: QuotationAlt[];
  merek?: string;
  subKategori?: string;
  spesifikasi?: string;
  qty?: number | string;
  hargaPenawaran?: number | string;
  realisasiPengajuan?: number | string;
  statusBarangAdmin?: string;
  perusahaanAdminItem?: string;
  hargaTayang?: number | string;
  /** Harga tayang isian Admin Specialist; didahulukan dari isian Sales. */
  hargaTayangAdmin?: number | string;
  linkInaproc?: string;
  /** Link tayang isian Admin Specialist; didahulukan dari isian Sales. */
  linkInaprocAdmin?: string;
  tayangInaprocAdmin?: string;
  /** Isian siap pakai (usulan sales); menimpa turunan dari Inaproc. */
  extra?: Partial<QuotationLine>;
};

export type QuotationLine = {
  name: string;
  spec: string;
  qty: number;
  price: number;
  subtotal: number;
  /** Kunci foto barang; kosong = per merek. */
  photoKey?: string;
  /** Default "unit". */
  unit?: string;
  /** Default "Ready". */
  status?: string;
  tkdn?: string;
  link?: string;
  /** Link InaProc barang untuk penelusuran internal, tayang atau tidak; tidak dicetak di surat. */
  refLink?: string;
  listPrice?: number;
};

export type QuotationGroup = {
  /** Kunci stabil penyedia; dipakai untuk menyimpan nomor surat. */
  key: string;
  label: string;
  company: QuotationCompany | null;
  lines: QuotationLine[];
  total: number;
  /** Barang yang belum punya harga penawaran atau jumlah; surat tidak boleh terbit. */
  incomplete: string[];
};

/** Harga di surat = Total Harga Jual dari Product Details/Margin & Fee (HPP, ongkir, margin, fee, pajak); satuan = total / jumlah. */
export function sellingPrice(item: CostItem, qty: number): { total: number; price: number } {
  const total = computeFeeMargin([{ ...item, realisasiPengajuan: qty }]).hargaJual;
  return { total, price: qty > 0 ? Math.round(total / qty) : 0 };
}

export function findQuotationCompany(name: string): QuotationCompany | null {
  const text = name.toLowerCase();
  return QUOTATION_COMPANIES.find((c) => text.includes(c.key)) ?? null;
}

/** Hanya barang Done yang sudah punya penyedia, dikelompokkan per penyedia. */
export function groupQuotationItems(items: readonly QuotationItem[]): QuotationGroup[] {
  const groups = new Map<string, QuotationGroup>();

  for (const item of items) {
    const provider = String(item.perusahaanAdminItem ?? "").trim();
    if (!provider || String(item.statusBarangAdmin ?? "").trim().toLowerCase() !== "done") continue;

    const company = findQuotationCompany(provider);
    const key = company?.key ?? provider.toLowerCase();
    let group = groups.get(key);
    if (!group) {
      group = { key, label: company?.name ?? provider, company, lines: [], total: 0, incomplete: [] };
      groups.set(key, group);
    }

    const name = String(item.namaProduk || item.merek || item.subKategori || "Barang tanpa nama").trim();
    const realisasi = item.realisasiPengajuan;
    const qty = Number(realisasi === "" || realisasi == null ? item.qty : realisasi) || 0;
    const { total, price } = sellingPrice(item, qty);
    if (qty <= 0 || price <= 0) {
      group.incomplete.push(name);
      continue;
    }

    // Barang yang sudah tayang di Inaproc menampilkan link dan harga tayangnya di surat.
    const tayang = String(item.tayangInaprocAdmin ?? "").trim().toLowerCase() === "ya";
    const refLink = String(item.linkInaprocAdmin || item.linkInaproc || "").trim();
    const link = tayang ? refLink : "";
    const listPrice = tayang ? Number(item.hargaTayangAdmin) || Number(item.hargaTayang) || 0 : 0;
    group.lines.push({
      name,
      spec: String(item.spesifikasi ?? "").trim(),
      qty,
      price,
      subtotal: total,
      ...(item.fotoId || item.namaProduk ? { photoKey: photoKeyOf(item) } : {}),
      ...(link ? { link } : {}),
      ...(refLink ? { refLink } : {}),
      ...(listPrice > 0 ? { listPrice } : {}),
      ...item.extra,
    });
    group.total += total;
  }

  return Array.from(groups.values());
}

const lineQty = (qty: unknown, realisasi: unknown) => Number(realisasi === "" || realisasi == null ? qty : realisasi) || 0;

/** Produk alternatif bertanda "Tampilkan di SPH" milik penyedia grup ini (ikut penyedia barang utamanya); yang belum lengkap harga/jumlahnya dilewati. */
export function alternativeLines(items: readonly QuotationItem[], group: QuotationGroup): QuotationLine[] {
  const lines: QuotationLine[] = [];
  for (const item of items) {
    for (const alt of item.produkAlternatif ?? []) {
      if (alt.tampilkanSph !== true) continue;
      const provider = String(item.perusahaanAdminItem ?? "").trim();
      if (!provider || (findQuotationCompany(provider)?.key ?? provider.toLowerCase()) !== group.key) continue;
      const qty = lineQty(alt.qty, alt.realisasiPengajuan);
      const { total, price } = sellingPrice({ ...alt, kategori: alt.kategori ?? item.kategori }, qty);
      if (qty <= 0 || price <= 0) continue;
      const tayang = String(alt.tayangInaprocAdmin ?? "").trim().toLowerCase() === "ya";
      const link = tayang ? String(alt.linkInaproc ?? "").trim() : "";
      const listPrice = tayang ? Number(alt.hargaTayang) || 0 : 0;
      lines.push({
        name: String(alt.namaProduk || alt.merek || item.subKategori || "Produk alternatif").trim(),
        ...(alt.namaProduk ? { photoKey: photoKeyOf(alt) } : {}),
        spec: String(alt.spesifikasi ?? "").trim(),
        qty,
        price,
        subtotal: total,
        ...(link ? { link } : {}),
        ...(listPrice > 0 ? { listPrice } : {}),
      });
    }
  }
  return lines;
}

export function isIssuable(group: QuotationGroup): group is QuotationGroup & { company: QuotationCompany } {
  return group.company !== null && group.incomplete.length === 0 && group.lines.length > 0;
}

/** "ADMIN_SALES" / "BUDI SANTOSO" menjadi "Admin Sales" / "Budi Santoso". */
export function toTitleCase(text: string): string {
  return text
    .replace(/_/g, " ")
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean)
    .map((word) => word[0].toUpperCase() + word.slice(1))
    .join(" ");
}

/** Penanda tangan selalu requestor (tidak ada penanda tangan tetap per perusahaan); jabatannya mengikuti role-nya. */
export function signerFor(company: QuotationCompany, requestor: string, role?: string): Signer {
  return {
    name: toTitleCase(requestor) || company.name,
    title: toTitleCase(role ?? "") || DEFAULT_SIGNER_TITLE,
  };
}

type RequestActor = { userId?: string; fullName?: string; role?: string };

/**
 * Penanda tangan SPH e-proc = requestor. Nama memakai kolom `requestor` (cadangan: nama akun); jabatan dan TTD
 * (Manajemen TTD) dari akun pemilik request: penerima tugas, atau pembuat bila tidak ada.
 * Leader yang membuat untuk dirinya sendiri berarti Leader itu yang menandatangani.
 */
export function requestSalesOf(request: { requestor?: string; createdBy?: RequestActor; assignedTo?: RequestActor }) {
  const owner = request.assignedTo?.userId ? request.assignedTo : request.createdBy;
  return {
    userId: owner?.userId ?? "",
    name: request.requestor || owner?.fullName || "",
    role: owner?.role,
  };
}

const ROMAN_MONTHS = ["I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X", "XI", "XII"];

/** `00001/SPH/MBL/XII/2026`; bulan dan tahun mengikuti waktu WIB. */
export function formatLetterNumber(seq: number, code: string, date: Date): string {
  const wib = new Date(date.getTime() + 7 * 3_600_000);
  return `${String(seq).padStart(5, "0")}/SPH/${code}/${ROMAN_MONTHS[wib.getUTCMonth()]}/${wib.getUTCFullYear()}`;
}

export function formatLetterDate(date: Date): string {
  return date.toLocaleDateString("id-ID", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "Asia/Jakarta",
  });
}

/** `provider` diisi bila request punya lebih dari satu surat, agar nama file tidak bertabrakan. */
export function quotationFileName(pemohon: string, requestId: string, provider?: string): string {
  const parts = ["Surat Penawaran Harga", pemohon || "Pemohon", requestId, provider ?? ""];
  const name = parts
    .map((part) => part.replace(/[\\/:*?"<>|]+/g, " ").replace(/\s+/g, " ").trim())
    .filter(Boolean)
    .join(" - ");
  return `${name}.pdf`;
}
