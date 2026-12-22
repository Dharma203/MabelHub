import { parseB2cPrice } from "@/lib/harga-b2c";

describe("parseB2cPrice", () => {
  it("menerima angka dan teks berpemisah ribuan", () => {
    expect(parseB2cPrice(15000000)).toEqual({ ok: true, value: 15000000 });
    expect(parseB2cPrice("15.000.000")).toEqual({ ok: true, value: 15000000 });
  });

  it("kosong atau 0 menghapus harga", () => {
    expect(parseB2cPrice("")).toEqual({ ok: true, value: null });
    expect(parseB2cPrice(null)).toEqual({ ok: true, value: null });
    expect(parseB2cPrice(0)).toEqual({ ok: true, value: null });
  });

  it("menolak negatif, pecahan, dan bukan angka", () => {
    expect(parseB2cPrice(-1).ok).toBe(false);
    expect(parseB2cPrice(10.5).ok).toBe(false);
    expect(parseB2cPrice("abc").ok).toBe(false);
  });
});
