/** Bentuk badan usaha di awal/akhir nama customer; tidak ikut singkatan. */
const LEGAL_FORMS = new Set([
  "PT", "CV", "UD", "PD", "TB", "NV", "FA", "FIRMA", "KOPERASI", "YAYASAN", "PERKUMPULAN",
  "PERSERO", "PERSERODA", "PERUM", "PERUMDA", "TBK", "LTD", "INC", "LLC", "CO", "PTE", "SDN", "BHD",
]);

const words = (text: string) => text.replace(/[^a-zA-Z\s]/g, " ").split(/\s+/).filter(Boolean);

/**
 * Selalu 4 huruf. "PT Abimana Makmur Sentosa Jaya Tbk" -> "AMSJ"; kurang dari 4 kata diisi huruf lanjutan
 * (2 kata: 2+2, 3 kata: 2+1+1, 1 kata: 4 huruf); lebih dari 4 kata ambil 4 huruf awal; masih kurang -> "X".
 */
export function customerCode(pemohon: string): string {
  const w = words(pemohon);
  while (w.length > 1 && LEGAL_FORMS.has(w[0].toUpperCase())) w.shift();
  while (w.length > 1 && LEGAL_FORMS.has(w[w.length - 1].toUpperCase())) w.pop();
  const take = [[4], [2, 2], [2, 1, 1]][w.length - 1] ?? [1, 1, 1, 1];
  let code = take.map((n, i) => w[i].slice(0, n)).join("");
  if (code.length < 4) code += w.map((x, i) => x.slice(take[i] ?? 1)).join("");
  return code.slice(0, 4).padEnd(4, "X").toUpperCase();
}

/** "Ahmad Toni Sugiman" -> "ATS"; 2 kata: awal tiap kata + huruf ke-2 kata terakhir; 1 kata: 3 huruf pertama. */
export function salesCodeFromName(fullName: string): string {
  const w = words(fullName);
  const code = w.length >= 3 ? w.map((x) => x[0]).join("") : w.length === 2 ? w[0][0] + w[1].slice(0, 2) : (w[0] ?? "").slice(0, 3);
  return code.toUpperCase();
}

/** Kode sales unik per nama: bentrok diberi angka di belakang (ATS, ATS2, ATS3). Urutan input menentukan siapa yang dapat kode polos. */
export function uniqueSalesCodes(fullNames: string[]): string[] {
  const used = new Set<string>();
  return fullNames.map((name) => {
    const base = salesCodeFromName(name) || "NA";
    let code = base;
    for (let n = 2; used.has(code); n++) code = `${base}${n}`;
    used.add(code);
    return code;
  });
}

/** `001-BEF-181226-UNTE`: no urut, kode sales, tanggal ddmmyy (WIB), kode customer. */
export function formatRequestId(input: {
  seq: number;
  sales: { fullName: string; salesCode?: string };
  date: Date;
  pemohon: string;
}): string {
  const date = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Jakarta", day: "2-digit", month: "2-digit", year: "2-digit" })
    .format(input.date)
    .replaceAll("/", "");
  const sales = input.sales.salesCode?.toUpperCase().replace(/[^A-Z0-9]/g, "") || salesCodeFromName(input.sales.fullName);
  return [String(input.seq).padStart(3, "0"), sales || "NA", date, customerCode(input.pemohon) || "NA"].join("-");
}
