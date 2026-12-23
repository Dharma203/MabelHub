import { catalogCategoryFor } from "./roles";

describe("catalogCategoryFor", () => {
  it("memecah kategori lama berdasarkan HDe pada nama", () => {
    expect(catalogCategoryFor("Main Product + Lainnya", "HDe LED Videotron")).toBe("Main Product");
    expect(catalogCategoryFor("Main Product + Lainnya", "Genset Silent 20 kVA")).toBe("Lainnya");
    expect(catalogCategoryFor("Meubelair", "HDe Kursi")).toBe("Meubelair");
    expect(catalogCategoryFor("Lainnya", "HDe X")).toBe("Lainnya");
  });
});
