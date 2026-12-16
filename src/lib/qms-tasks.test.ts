import {
  withCurrentOption,
  buildAdminResponseBody,
  completionRate,
  countByStatus,
  deriveTasks,
  priorityOf,
  partialItemState,
  remainingLabel,
  slaRemaining,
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

  it("validasi submit meminta harga tayang, perusahaan, vendor, realisasi, dan harga penawaran", () => {
    const items = [{ id: "a", subKategori: "IFP" }];
    const full = { hargaTayang: 5, perusahaanAdminItem: "PT X", vendorAdminItem: "V", realisasiPengajuan: 2, hargaPenawaran: 7 };
    expect(submitError(items, {})).toMatch(/Harga tayang/);
    expect(submitError(items, { a: { hargaTayang: 5 } })).toMatch(/Perusahaan/);
    expect(submitError(items, { a: { hargaTayang: 5, perusahaanAdminItem: "PT X" } })).toMatch(/Vendor/);
    expect(submitError(items, { a: { ...full, realisasiPengajuan: "" } })).toMatch(/Realisasi/);
    expect(submitError(items, { a: { ...full, hargaPenawaran: "" } })).toMatch(/Harga Penawaran/);
    expect(submitError(items, { a: full })).toBeNull();
  });

  it("validasi submit melewati barang Cancel", () => {
    expect(submitError([{ id: "a", statusBarangAdmin: "Cancel" }], {})).toBeNull();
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

describe("partialItemState", () => {
  it("partial bila realisasi lebih dari 0 tetapi kurang dari pengajuan", () => {
    expect(partialItemState([{ qty: 10, realisasiPengajuan: 6 }])).toBe("partial");
    expect(partialItemState([{ qty: 10, realisasiPengajuan: 10 }, { qty: 4, realisasiPengajuan: "1" }])).toBe("partial");
  });

  it("full bila semua realisasi sama dengan pengajuan", () => {
    expect(partialItemState([{ qty: 10, realisasiPengajuan: 10 }, { qty: "4", realisasiPengajuan: 4 }])).toBe("full");
  });

  it("kosong atau 0 bukan partial, dan campuran dengan yang belum terisi tidak dinilai", () => {
    expect(partialItemState([{ qty: 10 }])).toBeNull();
    expect(partialItemState([{ qty: 10, realisasiPengajuan: 0 }])).toBeNull();
    expect(partialItemState([{ qty: 10, realisasiPengajuan: 10 }, { qty: 3 }])).toBeNull();
    expect(partialItemState([])).toBeNull();
  });
});
