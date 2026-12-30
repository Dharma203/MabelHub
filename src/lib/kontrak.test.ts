import { detectDocType, safeFileName, sphNumbersOf, sphOwner } from "./kontrak";

const bytes = (...b: number[]) => Uint8Array.from(b);

it("jenis file harus cocok dengan isinya", () => {
  expect(detectDocType("a.PDF", bytes(0x25, 0x50, 0x44, 0x46))).toBe("application/pdf");
  expect(detectDocType("a.xlsx", bytes(0x50, 0x4b, 3, 4))).toContain("spreadsheetml");
  expect(detectDocType("a.pdf", bytes(0x50, 0x4b))).toBeNull();
  expect(detectDocType("a.exe", bytes(0x4d, 0x5a))).toBeNull();
});

it("nama file tidak bisa keluar folder", () => {
  expect(safeFileName("../../x/y.pdf")).not.toContain("/");
});

it("sphNumbers dipakai, sphNumber jadi cadangan", () => {
  expect(sphNumbersOf({ sphNumbers: ["1", "2"], sphNumber: "1" })).toEqual(["1", "2"]);
  expect(sphNumbersOf({ sphNumber: "1" })).toEqual(["1"]);
  expect(sphNumbersOf({})).toEqual([]);
});

it("pemilik SPH Mandiri adalah sales usulannya", () => {
  const request = { requestor: "Ani", assignedTo: { userId: "a" }, usulanSales: { sales: { userId: "b", fullName: "Budi" } } };
  expect(sphOwner("sales:mabel", request)).toEqual({ userId: "b", name: "Budi" });
  expect(sphOwner("mabel", request)).toEqual({ userId: "a", name: "Ani" });
});
