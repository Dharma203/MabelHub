import { formatRequestId } from "@/lib/request-id";

const sales = { fullName: "Beffry Rizkana", salesCode: "BEF" };
const date = new Date("2026-12-18T10:00:00+07:00");

describe("formatRequestId", () => {
  it("singkat nama panjang dari huruf awal tiap kata", () => {
    expect(formatRequestId({ seq: 1, sales, date, pemohon: "ABIMANTRANA RAJA MAKMUR SENTOSA" })).toBe("001-BEF-18122026-ARMS");
  });
  it("nama pendek diambil dua huruf per kata", () => {
    expect(formatRequestId({ seq: 12, sales, date, pemohon: "Universitas Terbuka" })).toBe("012-BEF-18122026-UNTE");
  });
  it("tanggal memakai WIB dan kode sales jatuh ke nama bila kosong", () => {
    const late = new Date("2026-12-17T20:00:00Z");
    expect(formatRequestId({ seq: 1000, sales: { fullName: "Toni Ramdan" }, date: late, pemohon: "Kementerian Agama" })).toBe("1000-TON-18122026-KEAG");
  });
});
