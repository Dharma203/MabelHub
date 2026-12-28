import { PPN_PCT, actualTotal, taxDefaultsToPpn, taxOption } from "@/lib/qms-tasks";

export { PPN_PCT };

/** Persentase per barang (margin dan fee dari nilai terima; PPN dan PPh dari DPP), kosong = belum diisi. */
export type FeePcts = { marginPct?: number | string; feeDinasPct?: number | string; feeSalesPct?: number | string; feeLeaderSalesPct?: number | string; hargaJualSatuan?: number | string; /** Harga jual sudah termasuk PPN (dicentang Leader di tab Margin & Fee). */ hargaJualTermasukPpn?: boolean };

export type CostItem = FeePcts & {
  kategori?: string;
  qty?: number | string;
  hargaTayangAdmin?: number | string;
  hargaPenawaran?: number | string;
  realisasiPengajuan?: number | string;
  sudahTermasukPajak?: string;
  sudahTermasukInstalasi?: string;
  biayaInstalasi?: number | string;
  ongkir?: number | string;
  statusBarangAdmin?: string;
  statusApprovalItem?: string;
};

/** Tarif tetap (persen); tidak diisi pengguna. */
export const PPH_PCT = 1.5;

const num = (v: unknown) => (Number.isFinite(Number(v)) ? Number(v) : 0);

export type FeeMarginResult = {
  /** Harga tayang Admin Spesialisasi x qty. */
  hargaTayang: number;
  /** HPP: total harga aktual vendor (termasuk pajak dan instalasi bila belum termasuk). */
  hpp: number;
  ongkir: number;
  /** HPP + ongkir. */
  biaya: number;
  /** Deal kontrak (harga jual), dihitung dari margin bersih. */
  hargaJual: number;
  dpp: number;
  ppn: number;
  /** Total tagihan = DPP + PPN. */
  gross: number;
  pph: number;
  /** Nilai terima = DPP - PPh. */
  nilaiTerima: number;
  /** Margin bersih dalam rupiah: nilai terima - biaya - fee. */
  margin: number;
  /** Margin bersih sebagai persen nilai terima (terisi otomatis bila harga jual satuan diisi manual). */
  marginPct: number;
  /** Fee = persen x nilai terima. */
  feeDinas: number;
  feeSales: number;
  feeLeaderSales: number;
  /** Ada barang yang margin + fee-nya (atau PPh) 100% atau lebih, jadi harga jualnya tidak bisa dihitung. */
  invalid: boolean;
};

/**
 * Sama dengan docs/Kalkulator keuangan proyek.html, per barang; margin, fee, dan ongkir diisi manual, PPN 11% dan PPh 1,5% tetap:
 * DPP = deal / (1 + PPN) bila harga jual barang itu dicentang sudah termasuk PPN, selain itu deal; nilai terima = DPP - PPh x DPP;
 * fee dan margin bersih adalah persen dari nilai terima, jadi nilai terima = biaya / (1 - margin% - fee%)
 * dan deal = nilai terima / ((1 - PPh) / (1 + PPN bila termasuk)). Bila harga jual satuan diisi manual, deal = satuan x qty dan margin dihitung balik.
 * Barang Cancel tidak ikut hitungan.
 */
export function computeFeeMargin(items: ReadonlyArray<CostItem>): FeeMarginResult {
  const live = items.filter((i) => i.statusBarangAdmin?.toLowerCase() !== "cancel" && i.statusApprovalItem !== "Cancel");
  const sum = { hargaTayang: 0, hpp: 0, ongkir: 0, deal: 0, dpp: 0, ppn: 0, pph: 0, nt: 0, margin: 0, feeDinas: 0, feeSales: 0, feeLeaderSales: 0 };
  let invalid = false;
  for (const i of live) {
    // Belum diatur Leader: ikuti pilihan pajak di Product Details.
    const incl = i.hargaJualTermasukPpn ?? taxDefaultsToPpn(i.sudahTermasukPajak);
    const hpp = num(actualTotal({ ...i, realisasiPengajuan: i.realisasiPengajuan || i.qty }, i.kategori === "ELEKTRONIK_INSTALASI"));
    const ongkir = num(i.ongkir);
    sum.hargaTayang += num(i.hargaTayangAdmin) * num(i.qty);
    sum.hpp += hpp;
    sum.ongkir += ongkir;
    const [m, fd, fs, fl] = [i.marginPct, i.feeDinasPct, i.feeSalesPct, i.feeLeaderSalesPct].map((v) => num(v) / 100);
    const t = PPN_PCT / 100;
    const manual = num(i.hargaJualSatuan);
    // Belum ada margin, fee, ongkir, atau harga manual: harga jual = HPP, pajak belum diterapkan.
    const p = manual || ongkir || m || fd || fs || fl ? PPH_PCT / 100 : 0;
    // nilai terima per rupiah deal
    const unit = (incl && p ? 1 / (1 + t) : 1) * (1 - p);
    const den = unit * (1 - m - fd - fs - fl);
    if (!manual && den <= 1e-9) { invalid = true; continue; }
    // Harga satuan diisi manual: deal tetap, margin menyesuaikan (seperti kalkulator).
    const deal = manual ? manual * (num(i.realisasiPengajuan) || num(i.qty)) : (hpp + ongkir) / den;
    const nt = deal * unit;
    const dpp = incl && p ? deal / (1 + t) : deal;
    sum.deal += deal;
    sum.dpp += dpp;
    sum.ppn += incl && p ? deal - dpp : 0;
    sum.pph += dpp * p;
    sum.nt += nt;
    sum.margin += manual ? nt - hpp - ongkir - nt * (fd + fs + fl) : nt * m;
    sum.feeDinas += nt * fd;
    sum.feeSales += nt * fs;
    sum.feeLeaderSales += nt * fl;
  }
  const r = Math.round;
  return {
    hargaTayang: r(sum.hargaTayang), hpp: r(sum.hpp), ongkir: r(sum.ongkir), biaya: r(sum.hpp + sum.ongkir),
    hargaJual: r(sum.deal), dpp: r(sum.dpp), ppn: r(sum.ppn), gross: r(sum.dpp + sum.ppn), pph: r(sum.pph), nilaiTerima: r(sum.nt),
    margin: r(sum.margin), marginPct: sum.nt ? Math.round((sum.margin / sum.nt) * 10000) / 100 : 0, feeDinas: r(sum.feeDinas), feeSales: r(sum.feeSales), feeLeaderSales: r(sum.feeLeaderSales), invalid,
  };
}

export type VendorRecapItem = CostItem & { id?: string; vendorAdminItem?: string; merek?: string; merekAdmin?: string; subKategori?: string; spesifikasi?: string; spesifikasiAdmin?: string };
export type VendorProduct = { id: string; name: string; spesifikasi: string; qty: number; harga: number; pajak: string; ongkir: number; hpp: number };
export type VendorRecap = { vendor: string; products: VendorProduct[]; hpp: number; ongkir: number };

/** Barang per vendor utama (vendor alternatif hanya pembanding); barang Cancel tidak ikut. */
export function recapByVendor(items: ReadonlyArray<VendorRecapItem>): VendorRecap[] {
  const byVendor = new Map<string, VendorRecap>();
  for (const i of items) {
    if (i.statusBarangAdmin?.toLowerCase() === "cancel" || i.statusApprovalItem === "Cancel") continue;
    const vendor = i.vendorAdminItem?.trim() || "";
    const row = byVendor.get(vendor) ?? { vendor, products: [], hpp: 0, ongkir: 0 };
    const { hpp, ongkir } = computeFeeMargin([i]);
    row.products.push({
      id: i.id ?? "",
      name: i.merekAdmin || i.merek || i.subKategori || "-",
      spesifikasi: i.spesifikasiAdmin || i.spesifikasi || "",
      qty: num(i.realisasiPengajuan) || num(i.qty),
      harga: num(i.hargaPenawaran),
      pajak: taxOption(i.sudahTermasukPajak),
      ongkir,
      hpp,
    });
    row.hpp += hpp;
    row.ongkir += ongkir;
    byVendor.set(vendor, row);
  }
  return [...byVendor.values()];
}

/** Bagi total rupiah rata ke `n` barang; sisa pembulatan masuk ke barang-barang awal. */
export function splitEvenly(total: number, n: number): number[] {
  if (n <= 0) return [];
  const rp = Math.max(0, Math.round(total));
  return Array.from({ length: n }, (_, i) => Math.floor(rp / n) + (i < rp % n ? 1 : 0));
}
