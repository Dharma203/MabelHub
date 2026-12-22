import { customerCode, formatRequestId, salesCodeFromName, uniqueSalesCodes } from "@/lib/request-id";

const sales = { fullName: "Beffry Rizkana", salesCode: "BEF" };
const date = new Date("2026-12-18T10:00:00+07:00");

describe("customerCode", () => {
  it.each([
    ["PT Abimana Makmur Sentosa Jaya", "AMSJ"],
    ["Abimana Makmur Sentosa Jaya TBK", "AMSJ"],
    ["PT. Abimana Makmur Sentosa Jaya, Tbk.", "AMSJ"],
    ["CV Maju Jaya", "MAJA"],
    ["Universitas Terbuka", "UNTE"],
    ["PT Kementerian", "KEME"],
    ["Badan Usaha Milik Negara", "BUMN"],
    ["Kementerian Pendidikan Tinggi Sains dan Teknologi", "KPTS"],
    ["PT A B", "ABXX"],
  ])("%s -> %s", (name, code) => expect(customerCode(name)).toBe(code));
});

describe("salesCodeFromName", () => {
  it.each([
    ["Ahmad Toni Sugiman", "ATS"],
    ["Toni Ramdan", "TRA"],
    ["Toni", "TON"],
  ])("%s -> %s", (name, code) => expect(salesCodeFromName(name)).toBe(code));
  it("unik bila bentrok", () => {
    expect(uniqueSalesCodes(["Ahmad Toni Sugiman", "Agus Tri Santoso", "Andi Tono Siregar"])).toEqual(["ATS", "ATS2", "ATS3"]);
  });
});

describe("formatRequestId", () => {
  it("tahun 2 digit, tanggal WIB, kode customer tanpa badan usaha", () => {
    expect(formatRequestId({ seq: 1, sales, date, pemohon: "PT Abimana Makmur Sentosa Jaya" })).toBe("001-BEF-181226-AMSJ");
  });
  it("tanggal memakai WIB dan kode sales jatuh ke nama bila kosong", () => {
    const late = new Date("2026-12-17T20:00:00Z");
    expect(formatRequestId({ seq: 1000, sales: { fullName: "Toni Ramdan" }, date: late, pemohon: "Kementerian Agama" })).toBe("1000-TRA-181226-KEAG");
  });
});
