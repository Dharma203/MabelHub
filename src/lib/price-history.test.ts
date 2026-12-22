import { priceChangeEntry } from "@/lib/price-history";

const now = new Date("2026-12-22T03:00:00.000Z");

describe("priceChangeEntry", () => {
  it("mencatat perubahan Harga Tayang", () => {
    const entry = priceChangeEntry({ hargaProduk: 100, hargaPartner: 80 }, { hargaProduk: 120, hargaPartner: 80 }, "Rina", now);
    expect(entry).toMatchObject({ hargaSebelum: 100, hargaSesudah: 120, partnerSebelum: 80, partnerSesudah: 80, user: "Rina" });
  });

  it("mencatat perubahan Harga Partner saja", () => {
    expect(priceChangeEntry({ hargaProduk: 100, hargaPartner: 80 }, { hargaProduk: 100, hargaPartner: 70 }, "Rina", now)).not.toBeNull();
  });

  it("tidak mencatat bila harga tetap", () => {
    expect(priceChangeEntry({ hargaProduk: "100", hargaPartner: 80 }, { hargaProduk: 100, hargaPartner: 80 }, "Rina", now)).toBeNull();
  });
});
