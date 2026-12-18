import {
  NO_SUB_KATEGORI,
  categoryLabel,
  categoryProgress,
  groupBySubKategori,
  orderedCategories,
} from "@/lib/e-procurement-approval";

describe("orderedCategories", () => {
  it("mengurutkan kategori mengikuti daftar kategori baku", () => {
    const statuses = {
      MAIN_PRODUCT_DAN_LAINNYA: "Masuk",
      MEUBELAIR: "Done",
      ELEKTRONIK_OFFICE: "Drafting",
    };
    expect(orderedCategories(statuses)).toEqual([
      "MEUBELAIR",
      "ELEKTRONIK_OFFICE",
      "MAIN_PRODUCT_DAN_LAINNYA",
    ]);
  });
});

describe("categoryProgress", () => {
  it("menghitung kategori selesai (Done atau Cancel) dari total kategori", () => {
    expect(
      categoryProgress({
        MEUBELAIR: "Done",
        ELEKTRONIK_OFFICE: "Cancel",
        MAIN_PRODUCT_DAN_LAINNYA: "Drafting",
        ELEKTRONIK_HOME_USE: "Masuk",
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

describe("groupBySubKategori", () => {
  it("mengelompokkan per sub kategori sesuai urutan kemunculan dan menjumlah qty", () => {
    const groups = groupBySubKategori([
      { subKategori: "Kursi", qty: 2 },
      { subKategori: "Meja", qty: "3" },
      { subKategori: "Kursi", qty: 5 },
    ]);
    expect(groups.map((g) => [g.subKategori, g.items.length, g.totalQty])).toEqual([
      ["Kursi", 2, 7],
      ["Meja", 1, 3],
    ]);
  });

  it("memasukkan sub kategori kosong ke grup bawaan dan menoleransi qty tak valid", () => {
    const groups = groupBySubKategori([{ qty: "x" }, { subKategori: "  ", qty: 1 }]);
    expect(groups).toHaveLength(1);
    expect(groups[0]).toMatchObject({ subKategori: NO_SUB_KATEGORI, totalQty: 1 });
  });

  it("daftar kosong menghasilkan tanpa grup", () => {
    expect(groupBySubKategori([])).toEqual([]);
  });
});
