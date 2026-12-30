import { parseQuotationRows, requestorFieldsForKlpd, splitSwastaKlpd } from "./eproc-product-fields";
import { canAccessQmsPath, portalOf } from "./qms-access";
import { getQmsMenu } from "../app/qms/qms-menu";
import { sphPerMonth } from "./qms-portal";
import { findQuotationCompany } from "./quotation";
import { SPECIALIST_CATEGORIES } from "./roles";

it("Swasta dipecah menjadi B2B dan B2C, segmennya mengikuti pilihan", () => {
  expect(splitSwastaKlpd(["Swasta", "Kementerian A"], "")).toEqual(["Kementerian A", "Swasta B2B", "Swasta B2C"]);
  expect(splitSwastaKlpd([], "b2c")).toEqual(["Swasta B2C"]);
  expect(requestorFieldsForKlpd("Swasta B2C", "", "", "PT A")).toEqual({ pemohon: "PT A", segmen: "B2C" });
  expect(requestorFieldsForKlpd("Swasta", "", "", "PT A")).toEqual({ pemohon: "PT A", segmen: "RING 4" });
});

it("membaca template Excel Form Quotation sesuai urutan kolom", () => {
  const [item, ...rest] = parseQuotationRows(
    [["Elektronik - Office", "LAPTOP", "Axioo", 2, "RAM 16 GB", 1000, "", "", ""], []],
    SPECIALIST_CATEGORIES,
  );
  expect(rest).toHaveLength(0);
  expect(item).toMatchObject({ kategori: "ELEKTRONIK_OFFICE", subKategori: "LAPTOP", merek: "Axioo", qty: 2, paguPerItem: 1000, hargaTayang: "" });
});

it("menghitung SPH per bulan menurut WIB", () => {
  const data = sphPerMonth(["2026-11-30T18:00:00Z", "2026-12-10T00:00:00Z", "2025-01-01T00:00:00Z", null], new Date("2026-12-18T00:00:00Z"));
  expect(data).toHaveLength(12);
  expect(data[11].total).toBe(2);
  expect(data.reduce((sum, d) => sum + d.total, 0)).toBe(2);
});

it("Bahtera Efisien tidak tertukar dengan Bahtera Arta Niaga", () => {
  expect(findQuotationCompany("BAHTERA EFISIEN")?.code).toBe("BEF");
  expect(findQuotationCompany("BAHTERA ARTA NIAGA")?.code).toBe("BAN");
});

it("Admin Sales boleh membuka halaman pengajuan, Admin Specialist tidak", () => {
  expect(canAccessQmsPath("ADMIN_SALES", "/qms/sales/eproc/baru")).toBe(true);
  expect(canAccessQmsPath("ADMIN_SALES", "/qms/leader/eproc-inbox")).toBe(true);
  expect(portalOf("ADMIN_SALES")).toBe("leader");
  // Sama dengan Leader Sales, kecuali menu Kontrak.
  expect(getQmsMenu("ADMIN_SALES")).toEqual(getQmsMenu("LEADER_SALES").filter((g) => g.title !== "Kontrak"));
  expect(canAccessQmsPath("ADMIN_SALES", "/qms/kontrak")).toBe(false);
  expect(canAccessQmsPath("SUPERADMIN", "/qms/kontrak")).toBe(false);
  expect(canAccessQmsPath("SALES", "/qms/kontrak")).toBe(true);
  expect(canAccessQmsPath("ADMIN_SPECIALIST", "/qms/sales/eproc")).toBe(false);
});
