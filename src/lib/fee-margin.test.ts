import { computeFeeMargin, recapByVendor, splitEvenly } from "./fee-margin";

const base = { qty: 1, hargaPenawaran: 1000, realisasiPengajuan: 1 };

describe("computeFeeMargin (HPP + ongkir + margin + fee)", () => {
  it("belum diisi apa pun: harga jual = HPP", () => {
    expect(computeFeeMargin([base]).hargaJual).toBe(1000);
  });

  it("margin dan fee persen dari HPP + ongkir, dijumlahkan tanpa PPN/PPh", () => {
    const r = computeFeeMargin([{ ...base, ongkir: 100, marginPct: 10, feeDinasPct: 5, feeSalesPct: 5, feeLeaderSalesPct: 2.5, hargaJualTermasukPpn: true }]);
    expect(r).toMatchObject({ biaya: 1100, hargaJual: 1348, margin: 110, marginPct: 10, feeDinas: 55, feeSales: 55, feeLeaderSales: 28, ppn: 0, pph: 0 });
  });

  it("pajak barang masuk HPP; realisasi kosong memakai qty; Cancel diabaikan", () => {
    expect(computeFeeMargin([
      { qty: 3, hargaPenawaran: 100, sudahTermasukPajak: "Belum" },
      { qty: 1, hargaPenawaran: 999, statusBarangAdmin: "Cancel" },
    ])).toMatchObject({ hpp: 333, hargaJual: 333 });
  });

  it("harga jual satuan manual: deal tetap, margin dihitung balik", () => {
    const r = computeFeeMargin([{ ...base, feeDinasPct: 10, hargaJualSatuan: 1250 }]);
    expect(r).toMatchObject({ hargaJual: 1250, feeDinas: 100, margin: 150, marginPct: 15 });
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
