import { deriveFinalStatus, describeItemEdit, parseApprovalEdit } from "./approval-edit";

const base = { id: "a", paguPerItem: 10, hargaTayang: 5, realisasiPengajuan: 2, catatanAdminItem: "" };

describe("harga penawaran di edit approval", () => {
  it("dibaca bila dikirim", () => {
    const r = parseApprovalEdit({ item: { ...base, hargaPenawaran: "750" } });
    expect(r.ok && r.value.kind === "item" && r.value.item.hargaPenawaran).toBe(750);
  });

  it("tidak ada di hasil bila klien lama tidak mengirimnya, dan tidak tercatat sebagai perubahan", () => {
    const r = parseApprovalEdit({ item: base });
    if (!r.ok || r.value.kind !== "item") throw new Error("parse gagal");
    expect(r.value.item.hargaPenawaran).toBeUndefined();
    expect(describeItemEdit({ ...base, hargaPenawaran: 750 }, r.value.item)).toEqual([]);
  });
});

describe("isian teks di edit approval", () => {
  const parse = (extra: Record<string, unknown>) => parseApprovalEdit({ item: { ...base, ...extra } });

  it("dibaca bila dikirim dan dirapikan", () => {
    const r = parse({ vendorAdminItem: " PT Vendor ", tayangInaprocAdmin: "Ya", statusBarangAdmin: "Done", linkEcom: "https://toko.test/x" });
    if (!r.ok || r.value.kind !== "item") throw new Error("parse gagal");
    expect(r.value.item).toMatchObject({ vendorAdminItem: "PT Vendor", tayangInaprocAdmin: "Ya", statusBarangAdmin: "Done" });
  });

  it("menolak status, tayang, dan link yang tidak valid", () => {
    expect(parse({ statusBarangAdmin: "Selesai" }).ok).toBe(false);
    expect(parse({ tayangInaprocAdmin: "Mungkin" }).ok).toBe(false);
    expect(parse({ linkInaproc: "javascript:alert(1)" }).ok).toBe(false);
  });

  it("field yang tidak dikirim tidak dicatat sebagai perubahan", () => {
    const r = parse({});
    if (!r.ok || r.value.kind !== "item") throw new Error("parse gagal");
    expect(describeItemEdit({ ...base, vendorAdminItem: "V", spesifikasi: "S" }, r.value.item)).toEqual([]);
  });

  it("perubahan teks tercatat", () => {
    const r = parse({ vendorAdminItem: "B", spesifikasi: "baru" });
    if (!r.ok || r.value.kind !== "item") throw new Error("parse gagal");
    expect(describeItemEdit({ ...base, vendorAdminItem: "A", spesifikasi: "lama" }, r.value.item)).toEqual(["Spesifikasi diubah", "Vendor A -> B"]);
  });
});

describe("status akhir approval QMS", () => {
  it("menerima RILIS SPH, PARTIAL SPH, REVISI, CANCEL, HOLD dan nilai lama; menolak yang lain", () => {
    for (const s of ["RILIS SPH", "PARTIAL SPH", "REVISI", "CANCEL", "HOLD"]) {
      expect(parseApprovalEdit({ statusAkhir: s }).ok).toBe(true);
    }
    expect(parseApprovalEdit({ statusAkhir: "Rilis Kontrak" }).ok).toBe(true);
    expect(parseApprovalEdit({ statusAkhir: "" }).ok).toBe(true);
    expect(parseApprovalEdit({ statusAkhir: "SELESAI" }).ok).toBe(false);
  });
});

describe("terms surat penawaran", () => {
  it("dirapikan dan disimpan sebagai daftar", () => {
    const r = parseApprovalEdit({ terms: [" Harga sudah termasuk PPN ", "", "  "] });
    expect(r.ok && r.value.kind === "terms" && r.value.terms).toEqual(["Harga sudah termasuk PPN"]);
  });

  it("daftar kosong diperbolehkan, terlalu panjang ditolak", () => {
    expect(parseApprovalEdit({ terms: [] }).ok).toBe(true);
    expect(parseApprovalEdit({ terms: ["x".repeat(501)] }).ok).toBe(false);
    expect(parseApprovalEdit({ terms: Array.from({ length: 61 }, () => "a") }).ok).toBe(false);
  });
});

describe("edit usulan sales di approval", () => {
  const kind = (body: unknown) => {
    const r = parseApprovalEdit(body);
    return r.ok ? r.value : r.error;
  };

  it("menerima status barang, mode harga, dan opsi tampilan tanpa harga", () => {
    expect(
      kind({ offers: [], settings: { modeHarga: "partner", showLink: false }, statuses: [{ id: "a", statusStok: "Indent", indentHari: 7 }] }),
    ).toEqual({
      kind: "offers",
      offers: [],
      settings: { modeHarga: "partner", showLink: false },
      statuses: [{ id: "a", statusStok: "Indent", indentHari: 7 }],
    });
  });

  it("menolak indent tanpa hari, status asing, dan body kosong", () => {
    expect(kind({ offers: [], statuses: [{ id: "a", statusStok: "Indent", indentHari: "" }] })).toMatch(/indent/i);
    expect(kind({ offers: [], statuses: [{ id: "a", statusStok: "Entah" }] })).toMatch(/status/i);
    expect(kind({ offers: [] })).toBe("Tidak ada perubahan");
  });
});

describe("status approval per barang", () => {
  const item = (statusApprovalItem: string) => parseApprovalEdit({ item: { id: "i1", statusApprovalItem } });

  it("menerima Approve, Revisi, Hold, Cancel dan kosong; menolak yang lain", () => {
    for (const s of ["Approve", "Revisi", "Hold", "Cancel", ""]) expect(item(s).ok).toBe(true);
    expect(item("Done").ok).toBe(false);
  });
});

describe("vendor alternatif di edit approval", () => {
  const parse = (extra: object) => {
    const r = parseApprovalEdit({ item: { ...base, ...extra } });
    if (!r.ok || r.value.kind !== "item") throw new Error("parse gagal");
    return r.value.item;
  };

  it("dirapikan, dan tidak ada di hasil bila tidak dikirim", () => {
    expect(parse({}).vendorAlternatif).toBeUndefined();
    expect(parse({ vendorAlternatif: [{ vendor: " V2 ", hargaPenawaran: "9", realisasiPengajuan: "" }] }).vendorAlternatif).toEqual([
      { vendor: "V2", hargaPenawaran: 9, realisasiPengajuan: "", sudahTermasukPajak: "", linkPembelian: "", ongkir: "", marginPct: "", feeDinasPct: "", feeSalesPct: "", feeLeaderSalesPct: "", hargaJualSatuan: "" },
    ]);
  });

  it("perubahan tercatat, tanpa perubahan tidak", () => {
    const alts = [{ vendor: "V2", hargaPenawaran: 9, realisasiPengajuan: 1 }];
    expect(describeItemEdit({ ...base }, parse({ vendorAlternatif: alts }))).toContain("Vendor alternatif diubah");
    expect(describeItemEdit({ ...base, vendorAlternatif: alts }, parse({ vendorAlternatif: alts }))).toEqual([]);
  });
});

describe("tampilkan produk alternatif di SPH", () => {
  it("dibaca bila valid, ditolak bila tidak", () => {
    expect(parseApprovalEdit({ altShow: { id: "a", index: 1, show: true } })).toEqual({ ok: true, value: { kind: "altShow", id: "a", index: 1, show: true } });
    expect(parseApprovalEdit({ altShow: { id: "a", index: -1, show: true } }).ok).toBe(false);
    expect(parseApprovalEdit({ altShow: { id: "a", index: 0, show: "ya" } }).ok).toBe(false);
  });
});

describe("deriveFinalStatus", () => {
  const done = (statusApprovalItem: string, statusBarangAdmin = "Done") => ({ statusApprovalItem, statusBarangAdmin });
  it("semua sama -> REVISI / CANCEL / HOLD", () => {
    expect(deriveFinalStatus([done("Revisi"), done("Revisi")])).toBe("REVISI");
    expect(deriveFinalStatus([done("Cancel"), done("Cancel")])).toBe("CANCEL");
    expect(deriveFinalStatus([done("Hold"), done("Hold")])).toBe("HOLD");
  });
  it("minimal satu Approve -> PARTIAL SPH, semua Approve -> RILIS SPH", () => {
    expect(deriveFinalStatus([done("Approve"), done("Revisi")])).toBe("PARTIAL SPH");
    expect(deriveFinalStatus([done("Approve"), done("Approve")])).toBe("RILIS SPH");
    expect(deriveFinalStatus([done(""), done("Approve")])).toBe("PARTIAL SPH");
  });
  it("kosong bila belum ada keputusan, campuran tanpa Approve, atau belum ada barang Done", () => {
    expect(deriveFinalStatus([done(""), done("")])).toBe("");
    expect(deriveFinalStatus([done("Revisi"), done("Hold")])).toBe("");
    expect(deriveFinalStatus([done("Approve", "Progress")])).toBe("");
    expect(deriveFinalStatus([])).toBe("");
  });
  it("barang Approve tapi belum Done tidak membuat RILIS SPH, hanya PARTIAL", () => {
    expect(deriveFinalStatus([done("Approve"), done("Approve", "Progress"), done("Approve", "")])).toBe("PARTIAL SPH");
    expect(deriveFinalStatus([done("Approve", "Progress"), done("Approve", "")])).toBe("");
  });
  it("barang yang dicancel admin diabaikan", () => {
    expect(deriveFinalStatus([done("Approve"), done("", "Cancel")])).toBe("RILIS SPH");
  });
});

describe("parseApprovalEdit feeMargin", () => {
  it("menerima margin/fee, harga jual satuan, dan centang PPN per barang; isian kosong tetap kosong", () => {
    expect(parseApprovalEdit({ feeMargin: { items: [{ id: "a", margin: "12.5", feeDinasPct: 2.5, feeSalesPct: "", feeLeaderSalesPct: 1, hargaJualSatuan: "1500000", hargaJualTermasukPpn: true }] } })).toEqual({
      ok: true,
      value: { kind: "feeMargin", items: [{ id: "a", marginPct: 12.5, feeDinasPct: 2.5, feeSalesPct: "", feeLeaderSalesPct: 1, hargaJualSatuan: 1500000, hargaJualTermasukPpn: true }] },
    });
  });

  it("menolak daftar barang hilang, barang tanpa id, persentase 100 ke atas, dan bukan angka", () => {
    const row = { id: "a" };
    expect(parseApprovalEdit({ feeMargin: {} }).ok).toBe(false);
    expect(parseApprovalEdit({ feeMargin: { items: [{ margin: 5 }] } }).ok).toBe(false);
    expect(parseApprovalEdit({ feeMargin: { items: [{ ...row, margin: 100 }] } }).ok).toBe(false);
    expect(parseApprovalEdit({ feeMargin: { items: [{ ...row, feeLeaderSalesPct: 100 }] } }).ok).toBe(false);
    expect(parseApprovalEdit({ feeMargin: { items: [{ ...row, feeSalesPct: "abc" }] } }).ok).toBe(false);
    expect(parseApprovalEdit({ feeMargin: { items: [{ ...row, hargaJualSatuan: -1 }] } }).ok).toBe(false);
  });
});

describe('isian Harga Vendor dari Leader', () => {
  it('menerima pajak, ongkir, dan margin, termasuk dikosongkan', () => {
    const parsed = parseApprovalEdit({ item: { id: '1', sudahTermasukPajak: 'Belum (Jangan Otomatis Menambah Pajak)', ongkir: 5000, marginPct: '' } })
    expect(parsed).toMatchObject({ ok: true, value: { item: { sudahTermasukPajak: 'Belum (Jangan Otomatis Menambah Pajak)', ongkir: 5000, marginPct: '' } } })
    expect(parseApprovalEdit({ item: { id: '1', feeSalesPct: 100 } }).ok).toBe(false)
  })
})
