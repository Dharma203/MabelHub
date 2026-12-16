import { buildSphEmail } from "./sph-email";

const input = {
  number: "00012/SPH/MBL/XII/2026",
  company: "Mabel Solusi Mandiri",
  requestId: "REQ-1",
  pemohon: "PT <A&B>",
  issuedBy: "Arie",
  issuedAt: new Date("2026-12-16T03:00:00Z"),
  lines: [
    { name: "Meja Kayu", qty: 2, price: 500000, subtotal: 1000000 },
    { name: "Laptop", qty: 1, price: 12000000, subtotal: 12000000 },
  ],
  total: 13000000,
};

describe("buildSphEmail", () => {
  it("memuat nomor surat, semua barang, dan total", () => {
    const mail = buildSphEmail(input);
    expect(mail.subject).toContain("00012/SPH/MBL/XII/2026");
    expect(mail.text).toContain("Rincian produk (2 item)");
    expect(mail.html).toContain("Meja Kayu");
    expect(mail.html).toContain("Laptop");
    expect(mail.html).toContain("RINCIAN PRODUK (2 ITEM)");
  });

  it("meloloskan karakter HTML dari nama pemohon", () => {
    const { html } = buildSphEmail(input);
    expect(html).not.toContain("<A&B>");
    expect(html).toContain("&#60;A&#38;B&#62;");
  });

  it("tombol Download PDF hanya muncul bila ada tautan", () => {
    expect(buildSphEmail(input).html).not.toContain("Download PDF");
    const withLink = buildSphEmail({ ...input, downloadUrl: "https://app.test/api/sph-download?k=x&s=y" });
    expect(withLink.html).toContain("Download PDF");
    expect(withLink.html).toContain("k=x&#38;s=y");
    expect(withLink.text).toContain("Download PDF: https://app.test/api/sph-download");
  });
});
