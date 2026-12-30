import {
  belowPartnerPrice,
  catalogPrice,
  maxDiscountAboveFloor,
  modeForSegment,
  parsePriceMode,
  priceAfterDiscount,
  describeRevision,
  parseProposalInput,
  prefillFromRequest,
  proposalFieldErrors,
  emptyItem,
  proposalHeaderFromRequest,
  attachmentPdfUrl,
  extraCatalogPhoto,
  proposalTotal,
  stockLabel,
  type SalesProposal,
} from "@/lib/sales-proposal";

const item = {
  id: "a",
  nama: "Videotron P2.5",
  qty: 2,
  harga: 1000,
  uom: "Unit",
  statusStok: "Ready",
  opsi: "utama",
};
const body = {
  perusahaan: "mabel",
  segmen: "B2B",
  pemohon: "PT Contoh Sejahtera",
  tanggalSurat: "2026-07-17",
  items: [item],
};

const errorOf = (input: unknown) => {
  const parsed = parseProposalInput(input);
  return parsed.ok ? null : parsed.error;
};

describe("parseProposalInput", () => {
  it("menerima usulan lengkap dan menandai barang tanpa katalog sebagai manual", () => {
    const parsed = parseProposalInput(body);
    expect(parsed.ok && parsed.value.items[0].isManual).toBe(true);
    expect(parsed.ok && parsed.value.modeHarga).toBe("srp");
  });

  it.each([
    [{ perusahaan: "lain" }, /Perusahaan/],
    [{ segmen: "" }, /Segmen/],
    [{ pemohon: " " }, /pemohon/],
    [{ tanggalSurat: "17-07-2026" }, /Tanggal/],
    [{ items: [] }, /minimal 1 produk/],
    [{ items: [{ ...item, uom: "" }] }, /satuan/],
    [{ items: [{ ...item, statusStok: "" }] }, /status stok/],
    [{ items: [{ ...item, statusStok: "Indent" }] }, /indent/],
    [{ items: [{ ...item, harga: 0 }] }, /harga/],
    [{ items: [{ ...item, lampiran: [{ url: "https://x/y.png" }] }] }, /gambar/],
    [{ items: [{ ...item, lampiran: [{ url: "/api/uploads/e-procurement/a.jpg" }] }] }, /Lokasi gambar/],
  ])("menolak %j", (override, message) => {
    expect(errorOf({ ...body, ...override })).toMatch(message);
  });
});

it.each(["Ready", "Limited", "Unavailable"])("menerima status stok %s", (statusStok) => {
  expect(errorOf({ ...body, items: [{ ...item, statusStok }] })).toBeNull();
});

describe("belowPartnerPrice", () => {
  const prices = new Map([["p1", 900]]);

  it("menolak barang katalog di bawah harga partner", () => {
    expect(belowPartnerPrice([{ produkId: "p1", nama: "A", harga: 800 }], prices)).toMatch(/Harga Partner/);
  });

  it("tidak membatasi barang manual", () => {
    expect(belowPartnerPrice([{ nama: "A", harga: 1 }], prices)).toBeNull();
  });
});

it("prefill melewati barang qty 0 dan Cancel", () => {
  const items = prefillFromRequest([
    { id: "1", merek: "Meja", qty: 3, hargaTayang: 500 },
    { id: "2", merek: "Kursi", qty: 0 },
    { id: "3", merek: "Lemari", qty: 1, statusBarangAdmin: "Cancel" },
  ]);
  expect(items).toEqual([expect.objectContaining({ sourceItemId: "1", nama: "Meja", qty: 3, harga: 500 })]);
});

it("total hanya menghitung penawaran utama", () => {
  expect(
    proposalTotal([
      { opsi: "utama", harga: 100, qty: 2 },
      { opsi: "alternatif", harga: 999, qty: 1 },
    ]),
  ).toBe(200);
});

it("label stok indent memuat lama hari", () => {
  expect(stockLabel({ statusStok: "Indent", indentHari: 14 })).toBe("Indent ±14 Hari Kerja");
});

it("riwayat revisi mencatat tambah, ubah, dan hapus", () => {
  const base = { pemohon: "A", items: [{ id: "1", nama: "Meja", qty: 1, harga: 10 }, { id: "2", nama: "Kursi", qty: 1, harga: 5 }] };
  const next = { pemohon: "A", items: [{ id: "1", nama: "Meja", qty: 2, harga: 10 }, { id: "3", nama: "Lemari", qty: 1, harga: 7 }] };
  expect(describeRevision(base as unknown as SalesProposal, next as unknown as SalesProposal)).toEqual([
    "Meja: qty 1 -> 2",
    "Tambah Lemari",
    "Hapus Kursi",
  ]);
});

describe("mode harga mengikuti segmen", () => {
  it("B2B = Harga Partner, B2C = Harga B2C, B2G dan lainnya = SRP", () => {
    expect(modeForSegment("B2B")).toBe("partner");
    expect(modeForSegment("B2C")).toBe("b2c");
    expect(modeForSegment("B2G-R1")).toBe("srp");
    expect(modeForSegment("")).toBe("srp");
  });

  it("memilih harga katalog sesuai mode, SRP bila harga mode kosong", () => {
    const info = { srp: 100, partner: 60, b2c: 0, linkMabel: "", linkArdit: "" };
    expect(catalogPrice(info, "srp")).toBe(100);
    expect(catalogPrice(info, "partner")).toBe(60);
    expect(catalogPrice(info, "b2c")).toBe(100);
    expect(catalogPrice({ ...info, b2c: 80 }, "b2c")).toBe(80);
    expect(parsePriceMode("b2c")).toBe("b2c");
    expect(parsePriceMode("aneh")).toBe("srp");
  });

  it("menghitung harga setelah diskon", () => {
    expect(priceAfterDiscount(1000, 35)).toBe(650);
    expect(priceAfterDiscount(1000, 0)).toBe(1000);
  });
});

describe("maxDiscountAboveFloor", () => {
  it("membatasi diskon agar harga tidak di bawah harga partner", () => {
    expect(maxDiscountAboveFloor(1000, 800)).toBe(20);
    expect(maxDiscountAboveFloor(1000, 650)).toBe(35);
    expect(maxDiscountAboveFloor(1000, 1000)).toBe(0);
    expect(maxDiscountAboveFloor(1000, 1200)).toBe(0);
  });

  it("tanpa harga partner tidak ada batas dari lantai", () => {
    expect(maxDiscountAboveFloor(1000, 0)).toBe(100);
    expect(maxDiscountAboveFloor(0, 500)).toBe(100);
  });
});

it("foto barang request langsung jadi lampiran; foto katalog yang sudah dilampirkan tidak tampil dobel", () => {
  const image = { url: "/api/katalog-produk/photo?key=k&size=full", caption: "" };
  const [item] = prefillFromRequest([{ id: "1", merek: "A", qty: 1 }], () => image);
  expect(item.lampiran).toEqual([image]);
  expect(attachmentPdfUrl(image.url)).toBe(`${image.url}&proxy=1`);
  expect(extraCatalogPhoto({ foto: image, lampiran: [image] })).toBeUndefined();
  expect(extraCatalogPhoto({ foto: image, lampiran: [] })).toBe(image);
});

it("bendera dan segmen terisi dari request", () => {
  expect(proposalHeaderFromRequest({ bendera: "Ardit", statusRing: "RING 2", klpd: "Kabupaten X" })).toEqual({ perusahaan: "ardit", segmen: "B2G-R2" });
  expect(proposalHeaderFromRequest({ klpd: "Swasta B2C" }).segmen).toBe("B2C");
  expect(proposalHeaderFromRequest({ klpd: "Kabupaten X" })).toEqual({ perusahaan: "", segmen: "" });
});

it("kesalahan per kolom usulan hilang setelah kolomnya diisi", () => {
  const draft = { perusahaan: "", segmen: "B2B", pemohon: "PT A", tanggalSurat: "2026-12-29", lokasiGambar: "", items: [emptyItem("a")] };
  const errors = proposalFieldErrors(draft);
  expect(Object.keys(errors.header)).toEqual(["perusahaan"]);
  expect(Object.keys(errors.items.a)).toEqual(["nama", "harga", "uom", "statusStok"]);
  const filled = { ...emptyItem("a"), nama: "A", harga: 1, uom: "Unit", statusStok: "Ready" as const };
  expect(proposalFieldErrors({ ...draft, perusahaan: "mabel", items: [filled] })).toEqual({ header: {}, items: { a: {} } });
});
