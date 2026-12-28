import { PPN_PCT, actualTotal, taxOption } from "@/lib/qms-tasks";

export { PPN_PCT };

/** Persentase per barang (margin dan fee dari HPP + ongkir), kosong = belum diisi. */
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
  sudahTermasukPajakInstalasi?: string;
  pajakInstalasi?: number | string;
  ongkir?: number | string;
  statusBarangAdmin?: string;
  statusApprovalItem?: string;
};

const num = (v: unknown) => (Number.isFinite(Number(v)) ? Number(v) : 0);

export type FeeMarginResult = {
  /** Harga tayang Admin Spesialisasi x qty. */
  hargaTayang: number;
  /** HPP: total harga aktual vendor (termasuk pajak dan instalasi bila belum termasuk). */
  hpp: number;
  ongkir: number;
  /** HPP + ongkir. */
  biaya: number;
  /** Deal kontrak (harga jual). */
  hargaJual: number;
  dpp: number;
  ppn: number;
  /** PPN dan PPh sementara tidak dihitung: dpp = gross = nilaiTerima = hargaJual, ppn = pph = 0. */
  gross: number;
  pph: number;
  nilaiTerima: number;
  /** Margin bersih dalam rupiah: harga jual - biaya - fee. */
  margin: number;
  /** Margin bersih sebagai persen HPP + ongkir (terisi otomatis bila harga jual satuan diisi manual). */
  marginPct: number;
  /** Fee = persen x (HPP + ongkir). */
  feeDinas: number;
  feeSales: number;
  feeLeaderSales: number;
};

/**
 * Per barang: harga jual = HPP + ongkir + margin + fee, dengan margin dan fee persen dari HPP + ongkir.
 * PPN dan PPh belum diterapkan. Bila harga jual satuan diisi manual, deal = satuan x qty dan margin dihitung balik.
 * Barang Cancel tidak ikut hitungan.
 */
export function computeFeeMargin(items: ReadonlyArray<CostItem>): FeeMarginResult {
  const live = items.filter((i) => i.statusBarangAdmin?.toLowerCase() !== "cancel" && i.statusApprovalItem !== "Cancel");
  const sum = { hargaTayang: 0, hpp: 0, ongkir: 0, deal: 0, margin: 0, feeDinas: 0, feeSales: 0, feeLeaderSales: 0 };
  for (const i of live) {
    const hpp = num(actualTotal({ ...i, realisasiPengajuan: i.realisasiPengajuan || i.qty }, i.kategori === "ELEKTRONIK_INSTALASI"));
    const ongkir = num(i.ongkir);
    const biaya = hpp + ongkir;
    const [m, fd, fs, fl] = [i.marginPct, i.feeDinasPct, i.feeSalesPct, i.feeLeaderSalesPct].map((v) => (biaya * num(v)) / 100);
    const manual = num(i.hargaJualSatuan);
    const deal = manual ? manual * (num(i.realisasiPengajuan) || num(i.qty)) : biaya + m + fd + fs + fl;
    sum.hargaTayang += num(i.hargaTayangAdmin) * num(i.qty);
    sum.hpp += hpp;
    sum.ongkir += ongkir;
    sum.deal += deal;
    sum.margin += manual ? deal - biaya - fd - fs - fl : m;
    sum.feeDinas += fd;
    sum.feeSales += fs;
    sum.feeLeaderSales += fl;
  }
  const r = Math.round;
  const biaya = sum.hpp + sum.ongkir;
  const deal = r(sum.deal);
  return {
    hargaTayang: r(sum.hargaTayang), hpp: r(sum.hpp), ongkir: r(sum.ongkir), biaya: r(biaya),
    hargaJual: deal, dpp: deal, ppn: 0, gross: deal, pph: 0, nilaiTerima: deal,
    margin: r(sum.margin), marginPct: biaya ? r((sum.margin / biaya) * 10000) / 100 : 0, feeDinas: r(sum.feeDinas), feeSales: r(sum.feeSales), feeLeaderSales: r(sum.feeLeaderSales),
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

/** Nilai terima = harga jual / (1 + PPN 11%) x (1 - PPh 1,5%); hanya keterangan, tidak memengaruhi harga jual. */
export const nilaiTerimaOf = (hargaJual: number) => Math.round((hargaJual / (1 + PPN_PCT / 100)) * 0.985);
