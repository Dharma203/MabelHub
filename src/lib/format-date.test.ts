import { fmtDate, fmtDateTime } from "./format-date";

describe("format tanggal", () => {
  it("memakai format dd-mm-yyyy", () => {
    expect(fmtDate("2026-12-08T03:00:00.000Z")).toBe("08-12-2026");
  });

  it("tanggal bisnis tidak bergeser oleh zona waktu klien", () => {
    // 2026-12-08 00:30 WIB = 2026-12-07 17:30 UTC
    expect(fmtDate("2026-12-07T17:30:00.000Z")).toBe("08-12-2026");
  });

  it("kosong atau tidak valid jadi '-'", () => {
    expect(fmtDate(null)).toBe("-");
    expect(fmtDate("bukan tanggal")).toBe("-");
    expect(fmtDateTime(undefined)).toBe("-");
  });

  it("fmtDateTime menambahkan jam WIB", () => {
    expect(fmtDateTime("2026-12-08T03:05:09.000Z")).toBe("08-12-2026 10:05:09");
  });
});
