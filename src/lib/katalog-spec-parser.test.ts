/** @jest-environment node */
import { buildSpecDetail, parseSpecText } from "./katalog-spec-parser";
import type { SpecField } from "./katalog-specs";

const fields: SpecField[] = [
  { key: "merek", label: "Merek" },
  { key: "tipe", label: "Tipe" },
  { key: "ram", label: "RAM" },
  { key: "spesifikasiProduk", label: "Spesifikasi Produk" },
  { key: "garansi", label: "Garansi" },
];

describe("parseSpecText", () => {
  it("memecah baris Label: Nilai dan menyambung baris lanjutan", () => {
    expect(parseSpecText("RAM: 8 GB\nPort: 48\nPoE\n\nGaransi: 1 Tahun")).toEqual([
      { label: "RAM", value: "8 GB" },
      { label: "Port", value: "48\nPoE" },
      { label: "Garansi", value: "1 Tahun" },
    ]);
  });

  it("nilai boleh memuat titik dua", () => {
    expect(parseSpecText("Waktu: 10:30")).toEqual([{ label: "Waktu", value: "10:30" }]);
  });

  it("teks kosong menghasilkan daftar kosong", () => {
    expect(parseSpecText("")).toEqual([]);
  });
});

describe("buildSpecDetail", () => {
  it("mencocokkan label ke key registry dan membuang merek", () => {
    const { detail } = buildSpecDetail("Merek: Dell\nTipe: S2421\nram: 8 GB", fields);
    expect(detail).toEqual({ tipe: "S2421", ram: "8 GB" });
  });

  it("label tak dikenal digabung ke informasiLainnya", () => {
    const { detail, unmatched } = buildSpecDetail("Tipe: X\nWarna Casing: Hitam", fields);
    expect(unmatched).toEqual([{ label: "Warna Casing", value: "Hitam" }]);
    expect(detail.informasiLainnya).toBe("Warna Casing: Hitam");
  });

  it("alias label panjang dipetakan ke field umum", () => {
    const { detail } = buildSpecDetail(
      "Sertifikat Alat Telekomunikasi dan/atau Perangkat Telekomunikasi: Memiliki",
      fields,
    );
    expect(detail.sertifikatTelekomunikasi).toBe("Memiliki");
  });
});
