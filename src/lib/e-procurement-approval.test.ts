import { categoryLabel, categoryProgress, orderedCategories } from "@/lib/e-procurement-approval";

describe("orderedCategories", () => {
  it("mengurutkan kategori mengikuti daftar kategori baku", () => {
    const statuses = {
      OTHER_PRODUCTS: "Masuk",
      MEUBELAIR: "Done",
      ELEKTRONIK_OFFICE: "Drafting",
    };
    expect(orderedCategories(statuses)).toEqual([
      "MEUBELAIR",
      "ELEKTRONIK_OFFICE",
      "OTHER_PRODUCTS",
    ]);
  });
});

describe("categoryProgress", () => {
  it("menghitung kategori selesai (Done atau Cancel) dari total kategori", () => {
    expect(
      categoryProgress({
        MEUBELAIR: "Done",
        ELEKTRONIK_OFFICE: "Cancel",
        MAIN_PRODUCT: "Drafting",
        OTHER_PRODUCTS: "Masuk",
      }),
    ).toEqual({ total: 4, closed: 2, percent: 50 });
  });

  it("tanpa kategori menghasilkan nol persen", () => {
    expect(categoryProgress({})).toEqual({ total: 0, closed: 0, percent: 0 });
  });
});

describe("categoryLabel", () => {
  it("memakai label baku, dan kode asing ditampilkan apa adanya", () => {
    expect(categoryLabel("MEUBELAIR")).toBe("Meubelair");
    expect(categoryLabel("KODE_BARU")).toBe("KODE_BARU");
  });
});
