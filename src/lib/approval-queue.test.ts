import { approvalBucket } from "@/lib/approval-queue";

describe("approvalBucket", () => {
  const done = { A: "Done", B: "Done" };

  it("menunggu: semua kategori Done, Cancel tidak menghalangi", () => {
    expect(approvalBucket({ categoryStatuses: done })).toBe("menunggu");
    expect(approvalBucket({ categoryStatuses: { A: "Done", B: "Cancel" } })).toBe("menunggu");
  });

  it("belum masuk antrean bila masih ada kategori berjalan atau semuanya Cancel", () => {
    expect(approvalBucket({ categoryStatuses: { A: "Drafting", B: "Masuk" } })).toBeNull();
    expect(approvalBucket({ categoryStatuses: { A: "Cancel" } })).toBeNull();
    expect(approvalBucket({})).toBeNull();
  });

  it("partial: status akhir PARTIAL SPH", () => {
    expect(approvalBucket({ categoryStatuses: done, statusAkhir: "PARTIAL SPH" })).toBe("partial");
  });

  it("partial: belum tuntas tapi sudah ada kategori Done", () => {
    expect(approvalBucket({ categoryStatuses: { A: "Done", B: "Drafting", C: "Masuk" } })).toBe("partial");
  });

  it("partial: satu kategori berisi 3 barang, baru 1 yang Done", () => {
    const items = [{ statusBarangAdmin: "Done" }, { statusBarangAdmin: "Progress" }, { statusBarangAdmin: "Todo" }];
    expect(approvalBucket({ categoryStatuses: { A: "Drafting" }, items })).toBe("partial");
  });

  it("barang Cancel tidak membuat partial, dan belum ada yang Done bukan partial", () => {
    expect(approvalBucket({ categoryStatuses: { A: "Done" }, items: [{ statusBarangAdmin: "Done" }, { statusBarangAdmin: "Cancel" }] })).toBe("menunggu");
    expect(approvalBucket({ categoryStatuses: { A: "Drafting" }, items: [{ statusBarangAdmin: "Progress" }, { statusBarangAdmin: "Todo" }] })).toBeNull();
  });

  it("selesai: RILIS SPH mengalahkan yang lain", () => {
    expect(approvalBucket({ categoryStatuses: done, statusAkhir: "RILIS SPH", items: [{ statusBarangAdmin: "Done" }, { statusBarangAdmin: "Todo" }] })).toBe("selesai");
  });
});
