import { formatRibuan, formatRupiah } from "./format-rupiah";

describe("formatRupiah", () => {
  it("memberi awalan Rp dan pemisah ribuan", () => {
    expect(formatRupiah(10000000)).toBe("Rp 10.000.000");
    expect(formatRupiah("2750000")).toBe("Rp 2.750.000");
    expect(formatRupiah(0)).toBe("Rp 0");
  });

  it("nilai kosong atau bukan angka jadi tanda hubung", () => {
    expect(formatRupiah("")).toBe("-");
    expect(formatRupiah(null)).toBe("-");
    expect(formatRupiah(undefined)).toBe("-");
    expect(formatRupiah("abc")).toBe("-");
  });
});

describe("formatRibuan", () => {
  it("pemisah ribuan tanpa awalan Rp", () => {
    expect(formatRibuan(10000000)).toBe("10.000.000");
    expect(formatRibuan(500)).toBe("500");
    expect(formatRibuan(0)).toBe("0");
  });

  it("kosong saat belum diisi", () => {
    expect(formatRibuan("")).toBe("");
    expect(formatRibuan(null)).toBe("");
    expect(formatRibuan("abc")).toBe("");
  });
});
