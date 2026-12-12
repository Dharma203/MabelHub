import { safeNextPath } from "./safe-next";

it("menerima path di aplikasi beserta query", () => {
  expect(safeNextPath("/e-procurement-response/REQ-1?tab=riwayat")).toBe(
    "/e-procurement-response/REQ-1?tab=riwayat",
  );
});

it("menolak tujuan kosong atau keluar aplikasi", () => {
  for (const next of [null, "", "/", "https://jahat.test", "//jahat.test", "/\\jahat.test", "/\t/jahat.test"]) {
    expect(safeNextPath(next)).toBeNull();
  }
});
