import {
  findQuotationCompany,
  formatLetterNumber,
  groupQuotationItems,
  isIssuable,
  quotationFileName,
  signerFor,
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

  it("memakai requestor bila penyedia belum punya penanda tangan", () => {
    const ardit = findQuotationCompany("ARDIT SOLUSI NUSANTARA")!;
    expect(signerFor(ardit, "Sari")).toEqual({ name: "Sari", title: "Account Manager" });
  });

  it("nama dan jabatan penanda tangan: huruf awal kapital, underscore jadi spasi", () => {
    const ardit = findQuotationCompany("ARDIT SOLUSI NUSANTARA")!;
    expect(signerFor(ardit, "BUDI SANTOSO", "ADMIN_SALES")).toEqual({ name: "Budi Santoso", title: "Admin Sales" });
    expect(signerFor(ardit, "sari", "SALES")).toEqual({ name: "Sari", title: "Sales" });
  });

  it("penanda tangan tetap perusahaan tidak berubah oleh role", () => {
    const mabel = findQuotationCompany("Mabel Solusi Mandiri")!;
    expect(signerFor(mabel, "BUDI", "SALES")).toEqual({ name: "Arie Muhamad Fajar", title: "Account Manager" });
  });
});
