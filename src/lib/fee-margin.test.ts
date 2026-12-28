import { computeFeeMargin, recapByVendor, splitEvenly } from "./fee-margin";

const base = { qty: 1, hargaPenawaran: 1000, realisasiPengajuan: 1 };

describe("computeFeeMargin (rumus kalkulator keuangan proyek)", () => {
  it("belum diisi apa pun: harga jual = HPP", () => {
    expect(computeFeeMargin([base]).hargaJual).toBe(1000);
  });

  it("margin dan fee dari nilai terima: deal = biaya / (1 - margin - fee)", () => {
    // biaya 1000 + ongkir 100; margin 10%, fee 5% + 5% + 2,5%
    const r = computeFeeMargin([{ ...base, ongkir: 100, marginPct: 10, feeDinasPct: 5, feeSalesPct: 5, feeLeaderSalesPct: 2.5 }]);
    expect(r).toMatchObject({ biaya: 1100, hargaJual: 1441, nilaiTerima: 1419, margin: 142, feeDinas: 71, feeSales: 71, feeLeaderSales: 35, invalid: false });
  });

  it("PPh memotong DPP; harga jual naik supaya nilai terima tetap menutup biaya", () => {
    const r = computeFeeMargin([{ ...base, marginPct: 0, ongkir: 1 }]);
    expect(r.hargaJual).toBe(Math.round(1001 / 0.985));
    expect(r).toMatchObject({ pph: Math.round(1001 / 0.985 * 0.015), nilaiTerima: 1001 });
  });

  it("harga jual sudah termasuk PPN: DPP = deal / (1 + PPN)", () => {
    const r = computeFeeMargin([{ ...base, marginPct: 10, hargaJualTermasukPpn: true }]);
    expect(r.hargaJual).toBe(Math.round(1000 / 0.9 / ((1 / 1.11) * 0.985)));
    expect(r.ppn).toBe(r.hargaJual - r.dpp);
    expect(r.gross).toBe(r.hargaJual);
  });

  it("PPN diabaikan bila harga jual belum termasuk PPN", () => {
    expect(computeFeeMargin([{ ...base, marginPct: 10 }]).hargaJual).toBe(Math.round(1000 / 0.9 / 0.985));
  });

  it("pajak dan instalasi barang masuk HPP; realisasi kosong memakai qty; Cancel diabaikan", () => {
    expect(computeFeeMargin([
      { qty: 3, hargaPenawaran: 100, sudahTermasukPajak: "Belum" },
      { qty: 1, hargaPenawaran: 999, statusBarangAdmin: "Cancel" },
    ])).toMatchObject({ hpp: 333, hargaJual: 333 });
  });

  it("margin + fee 100% atau lebih ditandai invalid", () => {
    expect(computeFeeMargin([{ ...base, marginPct: 60, feeDinasPct: 40 }])).toMatchObject({ invalid: true, hargaJual: 0 });
  });

  it("harga jual satuan manual: deal tetap, margin dihitung balik", () => {
    // deal 1250, PPh 1,5%: nilai terima 1231,25; fee 10% = 123; margin = 1231,25 - 1000 - 123 = 108
    const r = computeFeeMargin([{ ...base, feeDinasPct: 10, hargaJualSatuan: 1250 }]);
    expect(r).toMatchObject({ hargaJual: 1250, nilaiTerima: 1231, feeDinas: 123, margin: 108, marginPct: 8.78 });
  });

  it("belum dicentang Leader: ikut pilihan vendor di Product Details; centang eksplisit menang", () => {
    const withMargin = { ...base, marginPct: 10 };
    expect(computeFeeMargin([{ ...withMargin, sudahTermasukPajak: "Sudah" }]).ppn).toBeGreaterThan(0);
    expect(computeFeeMargin([{ ...withMargin, sudahTermasukPajak: "Sudah", hargaJualTermasukPpn: false }]).ppn).toBe(0);
  });
});

describe("recapByVendor", () => {
  it("mengelompokkan barang per vendor dan menjumlah ongkir, tanpa barang Cancel", () => {
    const item = { vendorAdminItem: "A", merek: "X", qty: 2, hargaPenawaran: 100, ongkir: 10 };
    expect(recapByVendor([item, { ...item, merek: "Y" }, { ...item, statusBarangAdmin: "Cancel" }])).toMatchObject([
      { vendor: "A", products: [{ name: "X", qty: 2, harga: 100, hpp: 200, ongkir: 10 }, { name: "Y", qty: 2 }], hpp: 400, ongkir: 20 },
    ]);
  });
});

it("splitEvenly membagi rata tanpa kehilangan rupiah", () => {
  expect(splitEvenly(100, 3)).toEqual([34, 33, 33]);
  expect(splitEvenly(0, 2)).toEqual([0, 0]);
});
