import {
  buildSupplierFilter,
  normalizeSupplierInput,
  parseIsTop,
  parseSupplierListQuery,
  supplierKategoriFor,
} from "./supplier";

const query = (search: string) =>
  parseSupplierListQuery(new URLSearchParams(search));

describe("parseSupplierListQuery", () => {
  it("memangkas pencarian dan membatasi halaman", () => {
    const parsed = query("q=%20mabel%20&page=0&pageSize=999");
    expect(parsed.q).toBe("mabel");
    expect(parsed.page).toBe(1);
    expect(parsed.pageSize).toBe(100);
    expect(query("page=abc&pageSize=abc")).toMatchObject({
      page: 1,
      pageSize: 25,
    });
    expect(query("")).toMatchObject({ page: 1, pageSize: 25 });
  });
});

describe("buildSupplierFilter", () => {
  it("hanya mencocokkan data yang belum dihapus dan meloloskan regex mentah", () => {
    const filter = buildSupplierFilter(query("q=a.b*c&perusahaan=MABEL"));
    expect(filter.deleted_at).toBeNull();
    expect(filter.perusahaan).toBe("MABEL");
    expect(filter.$or).toEqual(
      expect.arrayContaining([
        { name: { $regex: "a\\.b\\*c", $options: "i" } },
      ]),
    );
  });

  it("tanpa pencarian tidak menambah $or", () => {
    expect(buildSupplierFilter(query(""))).toEqual({ deleted_at: null });
  });
});

describe("parseIsTop", () => {
  it("menerima Ya/true/1 dan menolak nilai lain", () => {
    expect(parseIsTop("Ya")).toBe(true);
    expect(parseIsTop(true)).toBe(true);
    expect(parseIsTop(1)).toBe(true);
    expect(parseIsTop("Tidak")).toBe(false);
    expect(parseIsTop(undefined)).toBe(false);
  });
});

describe("normalizeSupplierInput", () => {
  it("menormalkan teks, mengosongkan field opsional, dan menyimpan tahun TOP", () => {
    const { fields, errors } = normalizeSupplierInput({
      perusahaan: "  MABEL SOLUSI MANDIRI ",
      name: " PT Maju Jaya ",
      tahun: "2025",
      sumber: "",
      pic_name: "Budi",
      is_top: "Ya",
      tahun_top: "2024",
    });

    expect(errors).toEqual([]);
    expect(fields).toEqual({
      perusahaan: "MABEL SOLUSI MANDIRI",
      name: "PT Maju Jaya",
      tahun: "2025",
      sumber: null,
      link_sumber: null,
      kategori: null,
      pic_name: "Budi",
      no_telepon: null,
      alamat: null,
      is_top: true,
      tahun_top: "2024",
    });
  });

  it("mengosongkan tahun TOP saat supplier belum TOP", () => {
    const { fields } = normalizeSupplierInput({
      perusahaan: "MABEL",
      name: "CV Abadi",
      tahun: "2025",
      is_top: "Tidak",
      tahun_top: "2023",
    });
    expect(fields.is_top).toBe(false);
    expect(fields.tahun_top).toBeNull();
  });

  it("menyebut field wajib yang kosong", () => {
    const { errors } = normalizeSupplierInput({ sumber: "Website" });
    expect(errors).toEqual([
      "Perusahaan wajib diisi",
      "Vendor wajib diisi",
      "Tahun wajib diisi",
    ]);
  });
});

describe("kategori supplier", () => {
  const base = { perusahaan: "MABEL", name: "PT A", tahun: "2025" };

  it("menerima pilihan yang dikenal (huruf besar-kecil bebas) dan boleh kosong", () => {
    expect(normalizeSupplierInput({ ...base, kategori: "main product" }).fields.kategori).toBe("MAIN PRODUCT");
    expect(normalizeSupplierInput(base).fields.kategori).toBeNull();
    expect(normalizeSupplierInput({ ...base, kategori: "ELEKTRONIK" }).errors).toEqual([]);
  });

  it("menolak kategori di luar pilihan", () => {
    expect(normalizeSupplierInput({ ...base, kategori: "BUKU" }).errors).toContain("Kategori tidak dikenali");
  });
});

describe("supplierKategoriFor", () => {
  it("memetakan kategori barang ke kategori vendor", () => {
    expect(supplierKategoriFor("ELEKTRONIK_OFFICE")).toBe("ELEKTRONIK");
    expect(supplierKategoriFor("MEUBELAIR")).toBe("MEUBELAIR");
    expect(supplierKategoriFor("MAIN_PRODUCT_DAN_LAINNYA")).toBe("MAIN PRODUCT");
    expect(supplierKategoriFor("LAINNYA")).toBe("LAINNYA");
    expect(supplierKategoriFor("")).toBe("");
  });
});

describe("Tahun TOP", () => {
  const base = { perusahaan: "PT A", name: "V", tahun: "2025", is_top: "Ya" };
  it("harus 4 digit angka bila vendor sudah TOP", () => {
    expect(normalizeSupplierInput({ ...base, tahun_top: "20x4" }).errors).toContain("Tahun TOP harus berupa angka 4 digit");
    expect(normalizeSupplierInput({ ...base, tahun_top: "24" }).errors).toHaveLength(1);
    expect(normalizeSupplierInput({ ...base, tahun_top: "2024" }).errors).toEqual([]);
    expect(normalizeSupplierInput({ ...base, tahun_top: "" }).errors).toEqual([]);
  });
  it("diabaikan bila belum TOP", () => {
    expect(normalizeSupplierInput({ ...base, is_top: "Tidak", tahun_top: "abc" })).toMatchObject({ errors: [], fields: { tahun_top: null } });
  });
});

describe("link_sumber", () => {
  const base = { perusahaan: "MABEL", name: "PT A", tahun: "2025" };
  it("opsional, harus http(s)", () => {
    expect(normalizeSupplierInput(base).fields.link_sumber).toBeNull();
    expect(normalizeSupplierInput({ ...base, link_sumber: " https://tokopedia.com/a " }).fields.link_sumber).toBe("https://tokopedia.com/a");
    expect(normalizeSupplierInput({ ...base, link_sumber: "tokopedia.com/a" }).errors).toEqual(["Link Sumber harus diawali http:// atau https://"]);
  });
});
