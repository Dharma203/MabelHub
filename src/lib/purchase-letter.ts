/** Aturan murni surat pembelian (RFQ dan PO) yang dibuat dari PR yang sudah disetujui. */
import { findQuotationCompany, QUOTATION_COMPANIES } from "@/lib/quotation";

export const LETTER_COLLECTION = "purchase_letters";
export const PURCHASING_ROLES = ["SUPERADMIN", "ADMIN_PURCHASING", "ADMIN_PROCUREMENT"] as const;
export const MAX_RFQ_VENDORS = 5;

export type LetterType = "RFQ" | "PO";

export type LetterVendor = { name: string; pic: string; phone: string; address: string };

export type PrItem = {
  itemId: string;
  nama: string;
  spesifikasi: string;
  qty: number;
  satuan: string;
  estimasiHpp: number | null;
};

export type ApprovedPr = {
  prNumber: string;
  procurementId: string;
  code: string;
  instansi: string;
  company: string;
  tanggalKebutuhan: string;
  lokasiKirim: string;
  items: PrItem[];
};

export type PurchaseLetter = {
  type: LetterType;
  number: string;
  prNumber: string;
  procurementId: string;
  company: string;
  vendor: LetterVendor;
  items: (Omit<PrItem, "estimasiHpp"> & { harga: number | null })[];
  /** RFQ: batas balasan vendor. PO: tanggal barang harus tiba. */
  dueDate: string;
  deliveryAddress: string;
  terms: string[];
  status: "AKTIF" | "BATAL";
  signerName: string;
  createdAt: Date;
  createdBy: string;
};

export type LetterDraft = Pick<PurchaseLetter, "vendor" | "items" | "dueDate" | "deliveryAddress" | "terms" | "company">;

type Result = { ok: true; drafts: LetterDraft[] } | { ok: false; status: 400 | 409; error: string };

export const DEFAULT_TERMS: Record<LetterType, string[]> = {
  RFQ: [
    "Harga sudah termasuk PPN dan ongkos kirim",
    "Cantumkan ketersediaan stok dan lama pengiriman",
    "Cantumkan garansi dan termin pembayaran",
    "Penawaran berlaku minimal 14 hari",
  ],
  PO: [
    "Harga sudah termasuk PPN dan ongkos kirim",
    "Barang harus baru dan sesuai spesifikasi",
    "Surat Jalan wajib mencantumkan nomor PO",
    "Pembayaran setelah barang diterima dan diperiksa",
  ],
};

const fail = (error: string, status: 400 | 409 = 400): Result => ({ ok: false, status, error });

const text = (value: unknown, max = 500) => (typeof value === "string" ? value.trim().slice(0, max) : "");

const record = (value: unknown) => (value && typeof value === "object" ? (value as Record<string, unknown>) : {});

const list = (value: unknown) => (Array.isArray(value) ? value : []);

/** Bendera surat mengikuti penyedia SPH (`ardit` atau `sales:<perusahaan>`), default Mabel. */
export const companyKeyFor = (quotationCompany: string) =>
  findQuotationCompany(quotationCompany.replace(/^sales:/, ""))?.key ?? "mabel";

export const todayWib = (now: Date) => new Date(now.getTime() + 7 * 3_600_000).toISOString().slice(0, 10);

function parseDate(value: unknown, today: string) {
  const date = text(value, 10);
  const parsed = new Date(`${date}T00:00:00Z`);
  // Dibandingkan ulang agar tanggal seperti 30 Februari ikut ditolak.
  const valid = !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === date;
  return valid && date >= today ? date : null;
}

function parseCommon(body: Record<string, unknown>, today: string) {
  const company = QUOTATION_COMPANIES.find((c) => c.key === body.company)?.key;
  const dueDate = parseDate(body.dueDate, today);
  const deliveryAddress = text(body.deliveryAddress);
  const terms = text(body.terms, 2000).split("\n").map((t) => t.trim()).filter(Boolean);
  return company && dueDate && deliveryAddress ? { company, dueDate, deliveryAddress, terms } : null;
}

const COMMON_ERROR = "Bendera, tanggal (tidak boleh lampau), dan alamat kirim wajib diisi";

const parseVendor = (raw: unknown): LetterVendor => {
  const v = record(raw);
  return { name: text(v.name, 200), pic: text(v.pic, 100), phone: text(v.phone, 50), address: text(v.address) };
};

const sameVendor = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

const active = (letters: PurchaseLetter[], prNumber: string, type: LetterType) =>
  letters.filter((l) => l.prNumber === prNumber && l.type === type && l.status === "AKTIF");

/** Satu RFQ per vendor, semuanya memuat seluruh barang PR. */
export function buildRfqs(pr: ApprovedPr, letters: PurchaseLetter[], body: Record<string, unknown>, today: string): Result {
  const common = parseCommon(body, today);
  if (!common) return fail(COMMON_ERROR);
  const vendors = list(body.vendors).map(parseVendor).filter((v) => v.name);
  if (vendors.length === 0) return fail("Isi minimal satu vendor");
  if (vendors.length > MAX_RFQ_VENDORS) return fail(`Maksimal ${MAX_RFQ_VENDORS} vendor`);
  const existing = active(letters, pr.prNumber, "RFQ").map((l) => l.vendor.name);
  for (const [index, vendor] of vendors.entries()) {
    const earlier = vendors.slice(0, index).map((v) => v.name);
    if ([...existing, ...earlier].some((name) => sameVendor(name, vendor.name))) {
      return fail(`Vendor ${vendor.name} sudah punya RFQ untuk PR ini`, 409);
    }
  }
  const items = pr.items.map(({ itemId, nama, spesifikasi, qty, satuan }) => ({ itemId, nama, spesifikasi, qty, satuan, harga: null }));
  return { ok: true, drafts: vendors.map((vendor) => ({ ...common, vendor, items })) };
}

/** Barang PR yang belum masuk PO aktif. */
export function unorderedItems(pr: ApprovedPr, letters: PurchaseLetter[]): PrItem[] {
  const ordered = new Set(active(letters, pr.prNumber, "PO").flatMap((l) => l.items.map((i) => i.itemId)));
  return pr.items.filter((i) => !ordered.has(i.itemId));
}

/** PO hanya untuk vendor yang sudah dikirimi RFQ; barang boleh dibagi ke beberapa vendor. */
export function buildPo(pr: ApprovedPr, letters: PurchaseLetter[], body: Record<string, unknown>, today: string): Result {
  const common = parseCommon(body, today);
  if (!common) return fail(COMMON_ERROR);
  const name = text(body.vendorName, 200);
  const rfq = active(letters, pr.prNumber, "RFQ").find((l) => sameVendor(l.vendor.name, name));
  if (!rfq) return fail("Pilih vendor yang sudah dikirimi RFQ", 409);

  const open = new Map(unorderedItems(pr, letters).map((i) => [i.itemId, i]));
  const items: PurchaseLetter["items"] = [];
  for (const raw of list(body.items)) {
    const { itemId, harga } = record(raw);
    const item = open.get(String(itemId));
    if (!item) return fail("Ada barang yang sudah masuk PO lain. Muat ulang halaman", 409);
    const price = Math.round(Number(harga));
    if (!Number.isSafeInteger(price) || price <= 0) return fail(`Harga ${item.nama} harus lebih dari 0`);
    const { nama, spesifikasi, qty, satuan } = item;
    items.push({ itemId: item.itemId, nama, spesifikasi, qty, satuan, harga: price });
    open.delete(item.itemId);
  }
  if (items.length === 0) return fail("Pilih minimal satu barang");
  return { ok: true, drafts: [{ ...common, vendor: rfq.vendor, items }] };
}

/** Alasan surat tidak boleh dibatalkan, atau null. */
export function cancelBlocker(letter: PurchaseLetter, letters: PurchaseLetter[]): string | null {
  if (letter.status === "BATAL") return "Surat sudah dibatalkan";
  const hasPo = letter.type === "RFQ" && active(letters, letter.prNumber, "PO").some((l) => sameVendor(l.vendor.name, letter.vendor.name));
  return hasPo ? "Batalkan PO vendor ini terlebih dahulu" : null;
}

const ROMAN = ["I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X", "XI", "XII"];

/** `0001/PO-MBL/XII/2026`; bulan mengikuti WIB. */
export function formatLetterNumber(type: LetterType, seq: number, company: string, date: Date) {
  const [year, month] = todayWib(date).split("-");
  const code = QUOTATION_COMPANIES.find((c) => c.key === company)?.code ?? "MBL";
  return `${String(seq).padStart(4, "0")}/${type}-${code}/${ROMAN[Number(month) - 1]}/${year}`;
}

export const letterTotal = (letter: Pick<PurchaseLetter, "items">) =>
  letter.items.reduce((sum, i) => sum + i.qty * (i.harga ?? 0), 0);
