import { appendFilterParams, countActiveFilters, sameFilters } from "./filter-state";

const EMPTY = { q: "", status: [] as string[], dateFrom: "" };

describe("filter-state", () => {
  it("menghitung tiap nilai multi-pilih dan tiap teks terisi", () => {
    expect(countActiveFilters(EMPTY)).toBe(0);
    expect(countActiveFilters({ q: "abc", status: ["Masuk", "Hold"], dateFrom: "" })).toBe(3);
  });

  it("membandingkan isi, bukan referensi array", () => {
    expect(sameFilters(EMPTY, { q: "", status: [], dateFrom: "" })).toBe(true);
    expect(sameFilters(EMPTY, { ...EMPTY, status: ["Masuk"] })).toBe(false);
  });

  it("hanya menulis filter terisi ke query string", () => {
    const params = appendFilterParams(new URLSearchParams({ page: "1" }), {
      q: "",
      status: ["Masuk", "Hold"],
      dateFrom: "2026-01-01",
    });
    expect(params.toString()).toBe("page=1&status=Masuk%2CHold&dateFrom=2026-01-01");
  });
});
