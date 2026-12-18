import { pdfText } from "./pdf-text";

describe("pdfText", () => {
  it("mengganti tanda inci/menit dari datasheet dengan kutip biasa", () => {
    expect(pdfText("14.0″, Full HD (1920 x 1080)")).toBe('14.0", Full HD (1920 x 1080)');
    expect(pdfText("321.7 x 207 mm (12.67″ x 8.15″)")).toBe('321.7 x 207 mm (12.67" x 8.15")');
    expect(pdfText("5′")).toBe("5'");
  });

  it("mempertahankan karakter yang dikenal font PDF dan membuang yang tidak bisa digambar", () => {
    expect(pdfText("Suhu 25°C × 2 – “ok” • 5µm")).toBe("Suhu 25°C × 2 – “ok” • 5µm");
    expect(pdfText("Tipe ① 日本")).toBe("Tipe 1 ");
  });

  it("tetap mengganti simbol matematika", () => {
    expect(pdfText("≥ 8GB")).toBe(">= 8GB");
  });
});
