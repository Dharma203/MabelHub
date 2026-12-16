import { defaultTerms } from "./sales-proposal";

describe("T&C bawaan", () => {
  it("hanya empat butir yang tercentang secara bawaan", () => {
    expect(defaultTerms()).toEqual([
      "Penawaran berlaku 14 hari sejak tanggal penawaran",
      "Estimasi pengiriman mengikuti status stok barang",
      "Harga sudah termasuk PPN",
      "Harga dan ketersediaan stok dapat berubah sewaktu-waktu",
    ]);
  });
});
