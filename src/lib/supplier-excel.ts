/**
 * Template dan parser impor Supplier. Kolom Excel memakai label yang dilihat
 * pengguna; nilai dinormalisasi lewat aturan yang sama dengan API (lib/supplier).
 */
import * as XLSX from "xlsx-js-style";

import {
  normalizeSupplierInput,
  type SupplierFields,
} from "./supplier";

type TemplateColumn = {
  key: keyof SupplierFields;
  header: string;
  width: number;
  samples: [string | boolean, string | boolean];
};

const COLUMNS: TemplateColumn[] = [
  {
    key: "perusahaan",
    header: "Perusahaan *",
    width: 30,
    samples: ["MABEL SOLUSI MANDIRI", "ARDIT SOLUSI NUSANTARA"],
  },
  { key: "kategori", header: "Kategori", width: 18, samples: ["ELEKTRONIK", "MEUBELAIR"] },
  { key: "tahun", header: "Tahun *", width: 12, samples: ["2025", "2024"] },
  { key: "sumber", header: "Sumber Vendor", width: 18, samples: ["Tokopedia", "Partner"] },
  { key: "link_sumber", header: "Link Sumber", width: 32, samples: ["https://tokopedia.com/toko-a", ""] },
  {
    key: "name",
    header: "Vendor *",
    width: 32,
    samples: ["PT Maju Jaya", "CV Sinar Abadi"],
  },
  { key: "is_top", header: "Sudah TOP?", width: 14, samples: ["Ya", "Tidak"] },
  { key: "tahun_top", header: "Tahun TOP", width: 12, samples: ["2024", ""] },
  { key: "pic_name", header: "PIC", width: 22, samples: ["Budi Santoso", "Siti Aminah"] },
  {
    key: "no_telepon",
    header: "No Telepon",
    width: 18,
    samples: ["081234567890", "081298765432"],
  },
  {
    key: "alamat",
    header: "Alamat",
    width: 40,
    samples: ["Jl. Merdeka No. 1, Jakarta", "Jl. Sudirman No. 2, Bandung"],
  },
];

/** Header Excel -> kunci internal; semuanya sudah dinormalisasi (huruf kecil, tanpa simbol). */
const ALIASES: Record<keyof SupplierFields, string[]> = {
  perusahaan: ["perusahaan", "company", "namaperusahaan"],
  name: ["vendor", "namavendor", "supplier", "namasupplier", "nama"],
  tahun: ["tahun", "year"],
  sumber: ["sumber", "sumbervendor", "source"],
  link_sumber: ["linksumber", "linksumbervendor", "link", "url"],
  kategori: ["kategori", "category"],
  pic_name: ["pic", "namapic", "picname"],
  no_telepon: ["notelepon", "telepon", "nohp", "nomorhp", "phone"],
  alamat: ["alamat", "address"],
  is_top: ["sudahtop", "top", "istop"],
  tahun_top: ["tahuntop", "toptahun"],
};

function pickColumn(
  row: Record<string, unknown>,
  aliases: string[],
): unknown {
  for (const [key, value] of Object.entries(row)) {
    const normalizedKey = key.toLowerCase().replace(/[^a-z0-9]/g, "");
    if (!aliases.includes(normalizedKey)) continue;
    if (String(value ?? "").trim() === "") continue;
    return value;
  }
  return "";
}

export function downloadSupplierTemplate(
  filename = "Template_Supplier.xlsx",
): void {
  const header = COLUMNS.map((c) => c.header);
  const rows = [header, ...COLUMNS[0].samples.map((_, i) => COLUMNS.map((c) => c.samples[i]))];
  const ws = XLSX.utils.aoa_to_sheet(rows);

  ws["!cols"] = COLUMNS.map((c) => ({ wch: c.width }));
  ws["!rows"] = [{ hpt: 26 }];

  header.forEach((_, index) => {
    const cell = ws[XLSX.utils.encode_cell({ r: 0, c: index })];
    if (!cell) return;
    cell.s = {
      font: { bold: true, color: { rgb: "FFFFFF" }, sz: 10, name: "Calibri" },
      fill: { patternType: "solid", fgColor: { rgb: "1D4ED8" } },
      alignment: { horizontal: "center", vertical: "center", wrapText: true },
    };
  });

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "Supplier");
  const output = XLSX.write(wb, { bookType: "xlsx", type: "array" });
  const blob = new Blob([output], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  setTimeout(() => {
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  }, 100);
}

export type SupplierImportParseResult = {
  items: SupplierFields[];
  errors: string[];
};

export async function parseSupplierExcelFile(
  file: File,
): Promise<SupplierImportParseResult> {
  const wb = XLSX.read(await file.arrayBuffer(), { type: "array" });
  const ws = wb.Sheets[wb.SheetNames[0]];
  if (!ws) throw new Error("File Excel tidak memiliki sheet data.");

  const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(ws, {
    defval: "",
  });
  const items: SupplierFields[] = [];
  const errors: string[] = [];

  rows.forEach((row, index) => {
    const normalized: Record<string, unknown> = {};
    for (const [key, aliases] of Object.entries(ALIASES)) {
      normalized[key] = pickColumn(row, aliases);
    }

    const hasAnyValue = Object.values(normalized).some(
      (value) => String(value ?? "").trim() !== "",
    );
    if (!hasAnyValue) return;

    const { fields, errors: rowErrors } = normalizeSupplierInput(normalized);
    if (rowErrors.length > 0) {
      errors.push(`Baris ${index + 2}: ${rowErrors.join(", ")}`);
    } else {
      items.push(fields);
    }
  });

  return { items, errors };
}
