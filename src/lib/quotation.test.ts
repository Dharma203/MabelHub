import {
  alternativeLines,
  findQuotationCompany,
  formatLetterNumber,
  groupQuotationItems,
  isIssuable,
  quotationFileName,
  signerFor,
  requestSalesOf,
  type QuotationItem,
} from "./quotation";

const item = (over: Record<string, unknown> = {}) => ({
  merek: "Videotron P4",
  qty: 2,
  hargaPenawaran: 1000,
  statusBarangAdmin: "Done",
  perusahaanAdminItem: "MABEL SOLUSI MANDIRI",
  ...over,
});

describe("groupQuotationItems", () => {
  it("memisahkan per penyedia dan menjumlahkan total", () => {
    const groups = groupQuotationItems([
      item(),
      item({ qty: 1, hargaPenawaran: "500" }),
      item({ perusahaanAdminItem: "ARDIT SOLUSI NUSANTARA" }),
    ]);
    expect(groups.map((g) => [g.key, g.lines.length, g.total])).toEqual([
      ["mabel", 2, 2500],
      ["ardit", 1, 2000],
    ]);
  });

  it("melewati barang belum Done atau tanpa penyedia", () => {
    expect(
      groupQuotationItems([item({ statusBarangAdmin: "Proses" }), item({ perusahaanAdminItem: "" })]),
    ).toEqual([]);
  });

  it("memakai realisasi pengajuan bila terisi", () => {
    expect(groupQuotationItems([item({ realisasiPengajuan: 5 })])[0].total).toBe(5000);
    expect(groupQuotationItems([item({ realisasiPengajuan: "" })])[0].total).toBe(2000);
  });

  it("menahan surat bila ada barang tanpa harga", () => {
    const [group] = groupQuotationItems([item(), item({ merek: "AC", hargaPenawaran: "" })]);
    expect(group.incomplete).toEqual(["AC"]);
    expect(isIssuable(group)).toBe(false);
  });

  it("menandai penyedia yang tidak punya kop", () => {
    const [group] = groupQuotationItems([item({ perusahaanAdminItem: "PT Lain" })]);
    expect(group.company).toBeNull();
    expect(isIssuable(group)).toBe(false);
  });
});

describe("link dan harga tayang Inaproc", () => {
  const base = { merek: "Switch", qty: 1, hargaPenawaran: 100, statusBarangAdmin: "Done", perusahaanAdminItem: "Ardit", linkInaproc: "https://katalog.inaproc.id/x", hargaTayang: 90 };

  it("muncul bila tayang Inaproc = Ya", () => {
    const [line] = groupQuotationItems([{ ...base, tayangInaprocAdmin: "Ya" }])[0].lines;
    expect(line.link).toBe("https://katalog.inaproc.id/x");
    expect(line.listPrice).toBe(90);
  });

  it("link tayang isian Admin Specialist didahulukan; tanpa nama produk memakai merek", () => {
    const line = (extra: object) => groupQuotationItems([{ ...base, tayangInaprocAdmin: "Ya", linkInaproc: "sales", ...extra }])[0].lines[0];
    expect(line({ linkInaprocAdmin: "admin" }).link).toBe("admin");
    expect(line({ linkInaprocAdmin: "" }).link).toBe("sales");
    expect(line({ namaProduk: "", merek: "HDE" }).name).toBe("HDE");
  });

  it("harga tayang isian Admin Specialist didahulukan dari isian Sales", () => {
    const price = (extra: object) => groupQuotationItems([{ ...base, tayangInaprocAdmin: "Ya", hargaTayang: 100, ...extra }])[0].lines[0].listPrice;
    expect(price({ hargaTayangAdmin: 200 })).toBe(200);
    expect(price({ hargaTayangAdmin: "" })).toBe(100);
  });

  it("tidak muncul bila bukan Ya", () => {
    const [line] = groupQuotationItems([{ ...base, tayangInaprocAdmin: "Tidak" }])[0].lines;
    expect(line.link).toBeUndefined();
    expect(line.listPrice).toBeUndefined();
  });
});

describe("format surat", () => {
  it("membuat nomor dengan bulan romawi menurut WIB", () => {
    expect(formatLetterNumber(1, "MBL", new Date("2026-12-04T03:00:00Z"))).toBe("00001/SPH/MBL/XII/2026");
    expect(formatLetterNumber(42, "ARD", new Date("2026-12-31T20:00:00Z"))).toBe("00042/SPH/ARD/I/2027");
  });

  it("membuat nama file tanpa karakter terlarang", () => {
    expect(quotationFileName("RS Hermina / Arcamanik", "REQ-1")).toBe(
      "Surat Penawaran Harga - RS Hermina Arcamanik - REQ-1.pdf",
    );
    expect(quotationFileName("Budi", "REQ-1", "Ardit Solusi Nusantara")).toBe(
      "Surat Penawaran Harga - Budi - REQ-1 - Ardit Solusi Nusantara.pdf",
    );
  });

  it("memakai requestor sebagai penanda tangan", () => {
    const ardit = findQuotationCompany("ARDIT SOLUSI NUSANTARA")!;
    expect(signerFor(ardit, "Sari")).toEqual({ name: "Sari", title: "Account Manager" });
  });

  it("nama dan jabatan penanda tangan: huruf awal kapital, underscore jadi spasi", () => {
    const ardit = findQuotationCompany("ARDIT SOLUSI NUSANTARA")!;
    expect(signerFor(ardit, "BUDI SANTOSO", "ADMIN_SALES")).toEqual({ name: "Budi Santoso", title: "Admin Sales" });
    expect(signerFor(ardit, "sari", "SALES")).toEqual({ name: "Sari", title: "Sales" });
  });

  it("semua penyedia, termasuk Mabel Solusi Mandiri, memakai requestor (tidak ada penanda tangan tetap)", () => {
    const mabel = findQuotationCompany("Mabel Solusi Mandiri")!;
    expect(signerFor(mabel, "Muhamad Fatah Rozaq", "SALES")).toEqual({ name: "Muhamad Fatah Rozaq", title: "Sales" });
  });
});

describe("requestSalesOf", () => {
  it("penanda tangan adalah requestor; TTD dan jabatan dari penerima tugas", () => {
    const sales = requestSalesOf({
      requestor: "Ramadan",
      createdBy: { userId: "su", fullName: "Superadmin", role: "SUPERADMIN" },
      assignedTo: { userId: "rama", fullName: "Rama Akun", role: "SALES" },
    });
    expect(sales).toEqual({ userId: "rama", name: "Ramadan", role: "SALES" });
  });

  it("Leader yang membuat untuk dirinya sendiri menjadi penanda tangan", () => {
    const leader = { userId: "arie", fullName: "Arie Fajar", role: "LEADER_SPECIALIST" };
    expect(requestSalesOf({ requestor: "Arie Fajar", createdBy: leader, assignedTo: leader })).toEqual({ userId: "arie", name: "Arie Fajar", role: "LEADER_SPECIALIST" });
  });

  it("tanpa penerima tugas memakai pembuat; tanpa requestor memakai nama akun", () => {
    expect(requestSalesOf({ createdBy: { userId: "beffry", fullName: "Beffry", role: "SALES" } })).toEqual({ userId: "beffry", name: "Beffry", role: "SALES" });
    expect(requestSalesOf({ requestor: "Nama Lama" })).toEqual({ userId: "", name: "Nama Lama", role: undefined });
  });
});

describe("alternativeLines", () => {
  const alt = { merek: "Y", qty: 2, hargaPenawaran: 50, tampilkanSph: true };
  const item = { id: "a", merek: "X", perusahaanAdminItem: "Ardit Solusi Nusantara", statusBarangAdmin: "Done", qty: 1, hargaPenawaran: 10 };
  const group = (items: QuotationItem[]) => groupQuotationItems(items)[0];

  it("hanya yang ditandai dan lengkap, untuk penyedia grup itu", () => {
    const items: QuotationItem[] = [{ ...item, produkAlternatif: [alt, { ...alt, merek: "Z", tampilkanSph: false }, { ...alt, merek: "W", hargaPenawaran: 0 }] }];
    expect(alternativeLines(items, group(items)).map((l) => [l.name, l.subtotal])).toEqual([["Y", 100]]);
  });

  it("ikut penyedia barang utamanya", () => {
    const items: QuotationItem[] = [{ ...item, produkAlternatif: [alt] }, { ...item, id: "b", perusahaanAdminItem: "Mabel Solusi Mandiri", produkAlternatif: [{ ...alt, merek: "M" }] }];
    expect(alternativeLines(items, groupQuotationItems(items)[0]).map((l) => l.name)).toEqual(["Y"]);
  });
});

describe("harga surat = Total Harga Jual", () => {
  it("memakai margin, ongkir, dan fee barang, bukan harga vendor", () => {
    const [group] = groupQuotationItems([{ merek: "X", perusahaanAdminItem: "PT Mabel", statusBarangAdmin: "Done", qty: 2, realisasiPengajuan: 2, hargaPenawaran: 1000, ongkir: 100, marginPct: 10 }]);
    // biaya 2100 + margin 10% dari biaya; PPN dan PPh belum dihitung
    const total = 2310;
    expect(group.lines[0]).toMatchObject({ qty: 2, price: Math.round(total / 2), subtotal: total });
    expect(group.total).toBe(total);
  });

  it("tanpa pengaturan margin, harga = harga vendor", () => {
    const [group] = groupQuotationItems([{ merek: "X", perusahaanAdminItem: "PT Mabel", statusBarangAdmin: "Done", qty: 1, hargaPenawaran: 500 }]);
    expect(group.lines[0]).toMatchObject({ price: 500, subtotal: 500 });
  });
});
