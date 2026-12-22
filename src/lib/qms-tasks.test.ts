import {
  withCurrentOption,
  buildAdminResponseBody,
  completionRate,
  countByStatus,
  deriveTasks,
  priorityOf,
  remainingLabel,
  slaRemaining,
  cleanAltProducts,
  doneError,
  submitError,
  taskKey,
  toTaskStatus,
} from "@/lib/qms-tasks";

const NOW = new Date("2026-12-14T00:00:00Z").getTime();

const request = {
  requestId: "EPROC-2026-0085",
  pemohon: "Dinas Pendidikan",
  deadlineUsulan: "2026-12-16T00:00:00Z",
  categoryStatuses: { ELEKTRONIK_OFFICE: "Drafting", MEUBELAIR: "Drafting" },
  items: [
    { id: "a", kategori: "ELEKTRONIK_OFFICE", qty: 5 },
    { id: "b", kategori: "ELEKTRONIK_OFFICE", qty: "3" },
    { id: "c", kategori: "MEUBELAIR", qty: 10, statusBarangAdmin: "Done" },
    { id: "d", qty: 1 },
  ],
};

describe("withCurrentOption", () => {
  it("menambahkan nilai tersimpan yang tidak ada di opsi", () => {
    expect(withCurrentOption(["A", "B"], "C")).toEqual(["C", "A", "B"]);
  });

  it("tidak menggandakan nilai yang sudah ada dan mengabaikan nilai kosong", () => {
    expect(withCurrentOption(["A", "B"], "A")).toEqual(["A", "B"]);
    expect(withCurrentOption(["A"], "  ")).toEqual(["A"]);
    expect(withCurrentOption(["A"], undefined)).toEqual(["A"]);
  });
});

describe("qms-tasks", () => {
  it("memecah satu request menjadi satu task per kategori", () => {
    const tasks = deriveTasks([request], NOW);
    expect(tasks).toHaveLength(3);
    const el = tasks.find((t) => t.category === "ELEKTRONIK_OFFICE");
    expect(el).toMatchObject({ totalItems: 2, totalQty: 8, status: "Drafting", priority: "Urgent" });
    expect(tasks.find((t) => t.category === "MEUBELAIR")?.status).toBe("Done");
    expect(tasks.find((t) => t.category === "LAINNYA")?.status).toBe("Masuk");
  });

  it("memetakan status e-proc ke status task", () => {
    expect(toTaskStatus("Masuk")).toBe("Masuk");
    expect(toTaskStatus("hold")).toBe("Hold");
    expect(toTaskStatus("Cancel")).toBe("Cancel");
  });

  it("menghitung prioritas, sisa waktu, dan progres", () => {
    expect(priorityOf("2026-12-30T00:00:00Z", NOW)).toBe("Normal");
    expect(priorityOf(null, NOW)).toBe("Normal");
    expect(remainingLabel("2026-12-12T00:00:00Z", NOW)).toBe("Lewat 2 hari");
    const tasks = deriveTasks([request], NOW);
    expect(countByStatus(tasks)).toMatchObject({ total: 3, Done: 1, Drafting: 1 });
    expect(completionRate(tasks)).toBe(33);
  });

  it("kunci task unik per kategori dan status Done dari status barang", () => {
    const tasks = deriveTasks([request], NOW);
    expect(new Set(tasks.map((t) => t.key)).size).toBe(3);
    expect(tasks[0].key).toBe(taskKey("EPROC-2026-0085", tasks[0].category));
  });

  it("body admin-response mengirim semua item dan hanya mengubah item kategori task", () => {
    const task = deriveTasks([request], NOW).find((t) => t.category === "ELEKTRONIK_OFFICE")!;
    const body = buildAdminResponseBody(task, { a: { hargaTayang: 100 } });
    expect(body.items).toHaveLength(4);
    expect(body.items[0]).toMatchObject({ id: "a", hargaTayang: 100 });
    expect(body.items[2]).toMatchObject({ id: "c", statusBarangAdmin: "Done" });
  });

  it("barang Done wajib lengkap kecuali catatan dan foto; status lain bebas", () => {
    const done = { id: "a", subKategori: "IFP", statusBarangAdmin: "Done", qty: 2 };
    const full = {
      spesifikasi: "s", hargaTayang: 5, hargaTayangAdmin: 6, spesifikasiAdmin: "sa", linkInaprocAdmin: "https://c", linkEcomAdmin: "https://d", perusahaanAdminItem: "PT X", vendorAdminItem: "V", realisasiPengajuan: 2,
      hargaPenawaran: 7, linkInaproc: "https://a", linkEcom: "https://b", tayangInaprocAdmin: "Ya",
    };
    expect(submitError([done], {})).toMatch(/Perusahaan.*Harga Tayang \(Admin Spesialisasi\).*Vendor/);
    // Data Sales boleh kosong; yang wajib hanya bagian Admin Spesialisasi.
    expect(submitError([done], { a: { ...full, spesifikasi: "", hargaTayang: "", linkInaproc: "", linkEcom: "" } })).toBeNull();
    expect(submitError([done], { a: { ...full, linkEcomAdmin: "" } })).toMatch(/Link E-Commerce \(Admin Spesialisasi\)/);
    expect(submitError([done], { a: full })).toBeNull();
    expect(submitError([done], { a: { ...full, spesifikasiAdmin: "" } })).toMatch(/Spesifikasi \(Admin Spesialisasi\)/);
    expect(submitError([done], { a: { ...full, hargaTayangAdmin: "" } })).toMatch(/Harga Tayang \(Admin Spesialisasi\)/);
    expect(submitError([done], { a: { ...full, linkInaprocAdmin: "" } })).toMatch(/Link Inaproc \(Admin Spesialisasi\)/);
    expect(submitError([{ ...done, statusBarangAdmin: "Progress" }], {})).toBeNull();
  });

  it("Admin Specialist: Done hanya bila realisasi pengajuan sama dengan qty", () => {
    const done = {
      id: "a", subKategori: "IFP", statusBarangAdmin: "Done", qty: 5, paguPerItem: 9, spesifikasi: "s", hargaTayang: 5, hargaTayangAdmin: 6, spesifikasiAdmin: "sa", linkInaprocAdmin: "https://c", linkEcomAdmin: "https://d", perusahaanAdminItem: "PT X",
      vendorAdminItem: "V", hargaPenawaran: 7, linkInaproc: "https://a", linkEcom: "https://b", tayangInaprocAdmin: "Ya",
    };
    expect(submitError([done], { a: { realisasiPengajuan: 3 } })).toMatch(/Realisasi Pengajuan \(harus sama dengan Qty 5\)/);
    expect(submitError([done], { a: { realisasiPengajuan: 6 } })).toMatch(/harus sama dengan Qty 5/);
    expect(submitError([done], { a: { realisasiPengajuan: 5 } })).toBeNull();
    expect(doneError({ ...done, realisasiPengajuan: 3 })).toBeNull(); // Leader tidak dibatasi
  });

  it("vendor alternatif opsional, tapi bila ada wajib lengkap saat Done", () => {
    const done = {
      id: "a", merek: "X", statusBarangAdmin: "Done", spesifikasi: "s", hargaTayang: 5, hargaTayangAdmin: 6, spesifikasiAdmin: "sa", linkInaprocAdmin: "https://c", linkEcomAdmin: "https://d", perusahaanAdminItem: "PT X",
      vendorAdminItem: "V", realisasiPengajuan: 2, hargaPenawaran: 7, linkInaproc: "https://a", linkEcom: "https://b", tayangInaprocAdmin: "Ya",
    };
    expect(doneError(done)).toBeNull();
    expect(doneError({ ...done, vendorAlternatif: [] })).toBeNull();
    expect(doneError({ ...done, vendorAlternatif: [{}] })).toMatch(/Vendor Alternatif 1.*Harga Penawaran Alternatif 1.*Realisasi Alternatif 1/);
    expect(doneError({ ...done, vendorAlternatif: [{ vendor: "V2", hargaPenawaran: 9, realisasiPengajuan: 1 }] })).toBeNull();
  });

  it("produk alternatif opsional, tapi bila ada wajib lengkap saat Done", () => {
    const done = {
      id: "a", merek: "X", statusBarangAdmin: "Done", spesifikasi: "s", hargaTayang: 5, hargaTayangAdmin: 6, spesifikasiAdmin: "sa", linkInaprocAdmin: "https://c", linkEcomAdmin: "https://d", perusahaanAdminItem: "PT X",
      vendorAdminItem: "V", realisasiPengajuan: 2, hargaPenawaran: 7, linkInaproc: "https://a", linkEcom: "https://b", tayangInaprocAdmin: "Ya",
    };
    const full = {
      merek: "Y", qty: 1, spesifikasi: "s", hargaTayang: 5, hargaTayangAdmin: 6, spesifikasiAdmin: "sa", linkInaprocAdmin: "https://c", linkEcomAdmin: "https://d", linkInaproc: "https://a", linkEcom: "https://b",
      tayangInaprocAdmin: "Ya", vendorAdminItem: "V", hargaPenawaran: 7, realisasiPengajuan: 1,
    };
    expect(doneError({ ...done, produkAlternatif: [] })).toBeNull();
    expect(doneError({ ...done, produkAlternatif: [full] })).toBeNull();
    expect(doneError({ ...done, produkAlternatif: [{ ...full, linkEcom: "" }] })).toMatch(/Link E-Commerce Produk Alternatif 1/);
    // Pagu adalah data Sales: tidak pernah wajib untuk Done.
    expect(doneError({ ...done, produkAlternatif: [{ ...full, paguPerItem: 0 }] })).toBeNull();
    expect(doneError({ ...done, produkAlternatif: [{ ...full, vendorAlternatif: [{}] }] })).toMatch(/Vendor Alternatif 1 Produk Alternatif 1/);
    expect(cleanAltProducts([{ merek: " Y ", vendorAlternatif: [{ vendor: " V " }] }])[0]).toMatchObject({ merek: "Y", vendorAlternatif: [{ vendor: "V" }] });
  });

  it("tanpa klaim, status task mengikuti status request (open oleh ADMIN/SUPERADMIN)", () => {
    const base = { requestId: "R-1", items: [{ id: "x", kategori: "MEUBELAIR" }], categoryStatuses: { MEUBELAIR: "Masuk" } };
    expect(deriveTasks([{ ...base, claims: [], viewerStatus: "Drafting" }], NOW)[0].status).toBe("Drafting");
    expect(deriveTasks([{ ...base, claims: [], viewerStatus: "Hold" }], NOW)[0].status).toBe("Hold");
    const claimed = { ...base, claims: [{ group: "MEUBELAIR" }], viewerStatus: "Drafting" };
    expect(deriveTasks([claimed], NOW)[0].status).toBe("Masuk");
  });
});

describe("slaRemaining", () => {
  it("hitung mundur 24 jam sejak masuk, lalu overdue", () => {
    expect(slaRemaining("2026-12-13T02:00:00Z", NOW)).toEqual({ overdue: false, label: "02:00:00" });
    expect(slaRemaining("2026-12-12T21:00:00Z", NOW)).toEqual({ overdue: true, label: "Overdue 03:00:00" });
    expect(slaRemaining(null, NOW)).toBeNull();
  });
});

describe("isPendingTask", () => {
  it("hanya dari status approval Hold, barang Cancel diabaikan", async () => {
    const { isPendingTask } = await import("@/lib/qms-tasks");
    expect(isPendingTask({ items: [{ statusApprovalItem: "Approve" }, { statusApprovalItem: "Hold" }] })).toBe(true);
    expect(isPendingTask({ items: [{ statusApprovalItem: "Hold", statusBarangAdmin: "Cancel" }] })).toBe(false);
    expect(isPendingTask({ items: [{ statusBarangAdmin: "Hold" }] })).toBe(false);
  });
});

describe("approvalSummary", () => {
  it("meringkas status approval barang", async () => {
    const { approvalSummary } = await import("@/lib/qms-tasks");
    expect(approvalSummary([{}, {}])).toBe("-");
    expect(approvalSummary([{ statusApprovalItem: "Revisi" }, { statusApprovalItem: "Revisi" }])).toBe("Revisi");
    expect(approvalSummary([{ statusApprovalItem: "Revisi" }, { statusApprovalItem: "Approve" }, { statusApprovalItem: "Approve" }])).toBe("Revisi (1) · Approve (2)");
  });
});

describe("isRevisionTask", () => {
  it("hanya status akhir REVISI, dan lepas setelah status akhir berubah", async () => {
    const { isRevisionTask } = await import("@/lib/qms-tasks");
    expect(isRevisionTask({ request: { statusAkhir: "REVISI" } })).toBe(true);
    expect(isRevisionTask({ request: { statusAkhir: "RILIS SPH" } })).toBe(false);
    expect(isRevisionTask({ request: {} })).toBe(false);
    // Satu barang Revisi cukup, walau status akhir request belum REVISI (barang lain belum dinilai).
    const items = [{ statusApprovalItem: "Approve" }, { statusApprovalItem: "Revisi" }];
    expect(isRevisionTask({ request: { statusAkhir: "" }, items })).toBe(true);
    expect(isRevisionTask({ request: {}, items: [{ statusApprovalItem: "Revisi", statusBarangAdmin: "Cancel" }] })).toBe(false);
    expect(isRevisionTask({ request: {}, items: [{ statusApprovalItem: "Approve" }] })).toBe(false);
  });
});
