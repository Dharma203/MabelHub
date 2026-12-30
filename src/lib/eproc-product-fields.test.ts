import {
  catalogProductToItemFields,
  penyediaForBendera,
  subcategoriesForMainProductGroup,
  normalizeBrandKey,
  isSwastaKlpd,
  isValidStatusRing,
  requestorFieldsForKlpd,
  subcategoriesForGroup,
  validateBrandPhotos,
  photoKeyOf,
  validateProductFields,
} from "@/lib/eproc-product-fields";

describe("e-procurement product fields", () => {
  it("normalizes brand names for shared photo lookup", () => {
    expect(normalizeBrandKey("  Acme   Pro ")).toBe("acme pro");
  });

  it("filters subcategories by selected category", () => {
    expect(
      subcategoriesForGroup(
        [
          { subKategori: "Laptop", group: "ELEKTRONIK_HOME_USE" },
          { subKategori: "Printer", group: "ELEKTRONIK_OFFICE" },
          { subKategori: "PC AIO", group: "MAIN_PRODUCT_DAN_LAINNYA" },
        ],
        "MAIN_PRODUCT_DAN_LAINNYA",
      ),
    ).toEqual(["PC AIO"]);
  });

  it("detects Swasta KLPD like the plan activity flow", () => {
    expect(isSwastaKlpd("Swasta")).toBe(true);
    expect(isSwastaKlpd("Perusahaan Swasta")).toBe(true);
    expect(isSwastaKlpd("Kementerian X")).toBe(false);
  });

  it("maps institution and satker to existing request payload fields", () => {
    expect(
      requestorFieldsForKlpd("Kementerian X", "Kementerian X", "Satker A"),
    ).toEqual({ pemohon: "Kementerian X", segmen: "Satker A" });
    expect(requestorFieldsForKlpd("Swasta", "", "", "PT Contoh")).toEqual({
      pemohon: "PT Contoh",
      segmen: "RING 4",
    });
  });

  it("allows only RING 4 for Swasta and RING 1-3 otherwise", () => {
    expect(isValidStatusRing("Swasta", "RING 4")).toBe(true);
    expect(isValidStatusRing("Swasta", "RING 1")).toBe(false);
    expect(isValidStatusRing("Kementerian X", "RING 3")).toBe(true);
    expect(isValidStatusRing("Kementerian X", "RING 4")).toBe(false);
  });

  it("requires category per active product and one KLPD per request", () => {
    expect(validateProductFields([{ qty: 1, kategori: "MAIN_PRODUCT_DAN_LAINNYA" }], "")).toBe(
      "KLPD wajib diisi.",
    );
    expect(validateProductFields([{ qty: 1, kategori: "" }], "Kementerian X")).toContain(
      "kategori wajib diisi",
    );
    expect(
      validateProductFields([
        { qty: 0, kategori: "" },
        { qty: 1, kategori: "MEUBELAIR" },
      ], "Kementerian X"),
    ).toBeNull();
    expect(
      validateProductFields([
        { qty: 0, kategori: "" },
      ]),
    ).toBeNull();
  });

  it("accepts one bounded photo per active brand", () => {
    const result = validateBrandPhotos(
      { "Acme Pro": "data:image/png;base64,aGVsbG8=" },
      [{ merek: " acme   pro ", qty: 1 }],
    );
    expect(result).toEqual({
      ok: true,
      photos: { "acme pro": "data:image/png;base64,aGVsbG8=" },
    });
    expect(
      validateBrandPhotos({ "Other Brand": "data:image/png;base64,aGVsbG8=" }, [
        { merek: "Acme", qty: 1 },
      ]),
    ).toMatchObject({ ok: false });
  });

  it("accepts stored upload paths when revising a request", () => {
    expect(
      validateBrandPhotos(
        { Acme: "/api/uploads/e-procurement/req-123-acme-456.png" },
        [{ merek: "Acme", qty: 1 }],
      ),
    ).toEqual({
      ok: true,
      photos: { acme: "/api/uploads/e-procurement/req-123-acme-456.png" },
    });
  });
});

describe("pemisahan Main Product dan Lainnya", () => {
  const mappings = [
    { subKategori: "GENSET SILENT", group: "MAIN_PRODUCT_DAN_LAINNYA" },
    { subKategori: "GENSET OPEN", group: "MAIN_PRODUCT_DAN_LAINNYA" },
    { subKategori: "pc aio (all in one)", group: "MAIN_PRODUCT_DAN_LAINNYA" },
    { subKategori: "BATTERY", group: "MAIN_PRODUCT_DAN_LAINNYA" },
    { subKategori: "LAPTOP", group: "ELEKTRONIK_OFFICE" },
  ];

  it("memisahkan sub-kategori Main Product dari Lainnya", () => {
    const g = "MAIN_PRODUCT_DAN_LAINNYA";
    expect(subcategoriesForMainProductGroup(mappings, g, "MAIN")).toEqual([
      "GENSET SILENT",
      "GENSET OPEN",
      "pc aio (all in one)",
    ]);
    expect(subcategoriesForMainProductGroup(mappings, g, "LAINNYA")).toEqual(["BATTERY"]);
  });
});

describe("catalogProductToItemFields", () => {
  const mappings = [{ subKategori: "LAPTOP", group: "ELEKTRONIK_OFFICE" }];
  const categories = ["ELEKTRONIK_OFFICE", "MEUBELAIR"];

  it("mengisi baris dari produk katalog", () => {
    expect(
      catalogProductToItemFields(
        { namaProduk: "Laptop X", kategori: "Elektronik - Office", subKategori: "laptop", merek: "HDe", spesifikasiProduk: "i5 16GB", hargaProduk: 9000000, linkMabel: "m", linkArdit: "a" },
        categories,
        mappings,
        "Ardit",
      ),
    ).toEqual({ namaProduk: "Laptop X", merek: "HDe", kategori: "ELEKTRONIK_OFFICE", subKategori: "LAPTOP", spesifikasi: "i5 16GB", hargaTayang: 9000000, linkInaproc: "a" });
  });

  it("mengosongkan kategori yang tidak dikenal, merek default, dan harga nol", () => {
    expect(
      catalogProductToItemFields({ namaProduk: "Kursi", kategori: "Umum", merek: "Tanpa Merek", hargaProduk: 0 }, categories, mappings),
    ).toEqual({ namaProduk: "Kursi", merek: "", kategori: "", subKategori: "", spesifikasi: "Kursi", hargaTayang: "", linkInaproc: "" });
  });
});

describe("penyediaForBendera", () => {
  it("memetakan bendera ke kata kunci penyedia katalog", () => {
    expect(penyediaForBendera("CV Ardit Solusi Nusantara")).toBe("ardit");
    expect(penyediaForBendera("Mabel Solusi Mandiri")).toBe("mabel");
    expect(penyediaForBendera(" Lainnya ")).toBe("Lainnya");
  });
});

describe("kategori katalog Main Product / Lainnya", () => {
  const mappings = [{ subKategori: "VIDEOTRON", group: "MAIN_PRODUCT_DAN_LAINNYA" }];
  const categories = ["ELEKTRONIK_OFFICE", "MAIN_PRODUCT_DAN_LAINNYA"];

  it("keduanya masuk kategori form yang sama (admin Main Product + Lainnya)", () => {
    const main = catalogProductToItemFields({ namaProduk: "HDe LED", kategori: "Main Product", subKategori: "videotron" }, categories, mappings);
    const lain = catalogProductToItemFields({ namaProduk: "Genset", kategori: "Lainnya" }, categories, mappings);
    expect([main.kategori, lain.kategori]).toEqual(["MAIN_PRODUCT_DAN_LAINNYA", "MAIN_PRODUCT_DAN_LAINNYA"]);
    expect([main.mainGroup, lain.mainGroup]).toEqual(["MAIN", "LAINNYA"]);
    expect(main.subKategori).toBe("VIDEOTRON");
  });
});

describe("photoKeyOf", () => {
  it("foto per barang; barang lama per merek", () => {
    expect(photoKeyOf({ fotoId: "foto-a1", merek: "HDE" })).toBe("foto-a1");
    expect(photoKeyOf({ merek: " HDE " })).toBe("hde");
    expect(photoKeyOf({ fotoId: "a.b$", merek: "HDE" })).toBe("hde");
  });
  it("dua barang semerek boleh punya foto berbeda dari katalog", () => {
    const items = [{ fotoId: "foto-a", merek: "HDE", qty: 1 }, { fotoId: "foto-b", merek: "HDE", qty: 1 }];
    const url = (k: string) => `/api/katalog-produk/photo?key=${k}&size=full`;
    const result = validateBrandPhotos({ "foto-a": url("x"), "foto-b": url("y") }, items);
    expect(result).toEqual({ ok: true, photos: { "foto-a": url("x"), "foto-b": url("y") } });
  });
});
