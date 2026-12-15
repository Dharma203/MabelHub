/** @jest-environment node */
import { categoryStatusFromItems, requestStatusFromClaims, withViewerClaims } from "@/lib/e-procurement-claims";

const doc = {
  requestId: "REQ-1",
  statusUsulan: "Drafting",
  items: [
    { kategori: "MEUBELAIR", qty: 1 },
    { kategori: "ELEKTRONIK_HOME_USE", qty: 1 },
    { kategori: "ELEKTRONIK_OFFICE", qty: 1 },
  ],
  claims: {
    MEUBELAIR: {
      userId: "u1",
      fullName: "Admin Meubelair",
      takenAt: new Date("2026-12-10T03:30:41Z"),
      draftingStartedAt: new Date("2026-12-10T03:30:41Z"),
    },
    ELEKTRONIK_HOME_USE: {
      userId: "u2",
      fullName: "Admin Elektronik",
      takenAt: new Date("2026-12-10T04:40:47Z"),
      draftingStartedAt: new Date("2026-12-10T04:40:47Z"),
    },
  },
};

describe("withViewerClaims", () => {
  it("kategori tanpa klaim tampil Masuk untuk ADMIN, bukan mengikuti status request", () => {
    const result = withViewerClaims(doc, { userId: "admin", fullName: "Admin", groups: null });

    expect(result.categoryStatuses).toEqual({
      MEUBELAIR: "Drafting",
      ELEKTRONIK_HOME_USE: "Drafting",
      ELEKTRONIK_OFFICE: "Masuk",
    });
    expect(result.viewerStatus).toBe("Drafting");
  });

  it("kategori tanpa klaim tampil Masuk untuk specialist juga", () => {
    const result = withViewerClaims(doc, {
      userId: "u1",
      fullName: "Admin Meubelair",
      groups: ["MEUBELAIR", "ELEKTRONIK_OFFICE"],
    });

    expect(result.categoryStatuses.ELEKTRONIK_OFFICE).toBe("Masuk");
  });
});

describe("status kategori mengikuti barang", () => {
  const done = { statusBarangAdmin: "Done" };

  it("Done bila semua barang selain Cancel sudah Done", () => {
    expect(categoryStatusFromItems([done, done], "Drafting")).toBe("Done");
    expect(categoryStatusFromItems([done, { statusBarangAdmin: "Cancel" }], "Drafting")).toBe("Done");
  });

  it("Cancel bila semua barang Cancel", () => {
    expect(categoryStatusFromItems([{ statusBarangAdmin: "Cancel" }], "Drafting")).toBe("Cancel");
  });

  it("belum selesai: status tidak diubah, kecuali kategori tertutup dibuka lagi", () => {
    expect(categoryStatusFromItems([done, { statusBarangAdmin: "Progress" }], "Drafting")).toBeUndefined();
    expect(categoryStatusFromItems([done, { statusBarangAdmin: "Progress" }], "Hold")).toBeUndefined();
    expect(categoryStatusFromItems([done, { statusBarangAdmin: "Progress" }], "Done")).toBe("Drafting");
  });

  it("status request: semua kategori tertutup dan ada yang Done = Done", () => {
    expect(requestStatusFromClaims(["MEUBELAIR", "ELEKTRONIK_OFFICE"], (g) => (g === "MEUBELAIR" ? "Done" : "Cancel"))).toBe("Done");
    expect(requestStatusFromClaims(["MEUBELAIR"], () => "Cancel")).toBe("Cancel");
  });
});
