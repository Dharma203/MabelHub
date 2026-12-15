import { describeItemEdit, parseApprovalEdit } from "./approval-edit";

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
