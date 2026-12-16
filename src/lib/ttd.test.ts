import { MAX_TTD_BYTES, detectSignatureImage, normalizeTtdInput, ttdCompanyName } from "./ttd";

const png = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
const jpg = Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, 0, 0]);
const webp = Uint8Array.from([...Buffer.from("RIFF"), 0, 0, 0, 0, ...Buffer.from("WEBP"), 0]);

describe("detectSignatureImage", () => {
  it("mengenali PNG, JPG, dan WebP dari byte awal", () => {
    expect(detectSignatureImage(png)).toEqual({ contentType: "image/png", extension: "png" });
    expect(detectSignatureImage(jpg)).toEqual({ contentType: "image/jpeg", extension: "jpg" });
    expect(detectSignatureImage(webp)).toEqual({ contentType: "image/webp", extension: "webp" });
  });

  it("menolak file lain walau namanya gambar", () => {
    expect(detectSignatureImage(Buffer.from("<svg></svg>"))).toBeNull();
    expect(detectSignatureImage(Buffer.from("GIF89a......."))).toBeNull();
  });
});

describe("normalizeTtdInput", () => {
  const userId = "6b20bfd215c84752daeed25a";

  it("menerima user dan perusahaan yang dikenal", () => {
    expect(normalizeTtdInput({ userId, perusahaan: "mabel" })).toEqual({ fields: { userId, perusahaan: "mabel" }, errors: [] });
  });

  it("menolak user kosong/tidak valid dan perusahaan tak dikenal", () => {
    expect(normalizeTtdInput({ userId: "", perusahaan: "mabel" }).errors).toEqual(["User wajib dipilih"]);
    expect(normalizeTtdInput({ userId, perusahaan: "lain" }).errors).toEqual(["Perusahaan wajib dipilih"]);
    expect(normalizeTtdInput({}).errors).toHaveLength(2);
  });

  it("batas ukuran 2 MB dan nama perusahaan dari kunci", () => {
    expect(MAX_TTD_BYTES).toBe(2 * 1024 * 1024);
    expect(ttdCompanyName("mekar")).toBe("Mekar Kreasi Mandiri");
  });
});
