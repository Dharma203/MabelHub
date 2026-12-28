/** Akses dan perubahan di halaman approval e-procurement. */
import { TAX_OPTIONS, cleanAltProducts, cleanAltVendors, taxOption, type AltProduct, type AltVendor } from "@/lib/qms-tasks";
import { rolesFor } from "@/lib/permissions";
import type { Role } from "@/lib/roles";
import { STOCK_STATUSES, type PriceMode, type StockStatus } from "@/lib/sales-proposal";

/** Leader hanya menjangkau request miliknya dan timnya (canViewRequest / ownerFilter). */
export const APPROVAL_ROLES: readonly Role[] = rolesFor("request.approve");

const NUMBER_FIELDS = {
  paguPerItem: "Pagu per item",
  hargaTayang: "Harga tayang",
  realisasiPengajuan: "Realisasi pengajuan",
  hargaPenawaran: "Harga penawaran",
  hargaTayangAdmin: "Harga tayang (Admin Spesialisasi)",
} as const;

/** Angka Harga Vendor yang boleh dikosongkan lagi (mis. margin dikosongkan saat harga jual diisi manual). */
const CLEARABLE_FIELDS = {
  biayaInstalasi: { label: "Biaya instalasi" },
  pajakInstalasi: { label: "Pajak instalasi" },
  ongkir: { label: "Ongkir" },
  hargaJualSatuan: { label: "Harga jual satuan" },
  marginPct: { label: "Margin", pct: true },
  feeDinasPct: { label: "Insentif 1", pct: true },
  feeSalesPct: { label: "Insentif 2", pct: true },
  feeLeaderSalesPct: { label: "Insentif 3", pct: true },
} as const;
type ClearableField = keyof typeof CLEARABLE_FIELDS;

const MAX_TERMS = 60;
const MAX_TERM_LENGTH = 500;

type NumberField = keyof typeof NUMBER_FIELDS;

/** Penilaian leader per barang di tab Product Details. */
export const ITEM_APPROVAL_STATUSES = ["Approve", "Revisi", "Hold", "Cancel"] as const;

/** Isian teks/pilihan yang boleh dikoreksi leader. Opsional: klien yang tidak mengirimnya tidak menghapus nilainya. */
const TEXT_FIELDS = {
  spesifikasi: { label: "Spesifikasi", max: 5000 },
  perusahaanAdminItem: { label: "Perusahaan", max: 200 },
  vendorAdminItem: { label: "Vendor", max: 200 },
  linkInaproc: { label: "Link Inaproc", max: 2000, url: true },
  linkEcom: { label: "Link E-Commerce", max: 2000, url: true },
  spesifikasiAdmin: { label: "Spesifikasi (Admin Spesialisasi)", max: 5000 },
  merekAdmin: { label: "Merek (Admin Spesialisasi)", max: 200 },
  linkInaprocAdmin: { label: "Link Inaproc (Admin Spesialisasi)", max: 2000, url: true },
  linkEcomAdmin: { label: "Link E-Commerce (Admin Spesialisasi)", max: 2000, url: true },
  tayangInaprocAdmin: { label: "Tayang Inaproc", max: 10, options: ["", "Ya", "Tidak"] },
  statusBarangAdmin: { label: "Status barang", max: 10, options: ["Todo", "Progress", "Hold", "Cancel", "Partial", "Revisi", "Done"] },
  statusApprovalItem: { label: "Status approval", max: 10, options: ["", ...ITEM_APPROVAL_STATUSES] },
  feedbackLeader: { label: "Feedback", max: 2000 },
  sudahTermasukPajak: { label: "Sudah termasuk pajak", max: 60, options: ["", ...TAX_OPTIONS] },
  sudahTermasukInstalasi: { label: "Sudah termasuk instalasi", max: 10, options: ["", "Sudah", "Belum"] },
  sudahTermasukPajakInstalasi: { label: "Instalasi sudah termasuk pajak", max: 10, options: ["", "Sudah", "Belum"] },
  linkPembelian: { label: "Link Pembelian", max: 2000, url: true },
} as const;

export type TextField = keyof typeof TEXT_FIELDS;

/** `hargaPenawaran` opsional: klien lama (halaman approval non-QMS) tidak mengirimnya dan nilainya tidak boleh terhapus. */
export type ItemEdit = { id: string; catatanAdminItem: string } & Record<Exclude<NumberField, "hargaPenawaran" | "hargaTayangAdmin">, number | ""> & {
  hargaPenawaran?: number | "";
  hargaTayangAdmin?: number | "";
  vendorAlternatif?: AltVendor[];
  produkAlternatif?: AltProduct[];
} & Partial<Record<TextField, string>> & Partial<Record<ClearableField, number | "">>;
export type OfferEdit = { id: string; harga: number };
/** Pengaturan tampilan usulan yang boleh diubah approver; yang tidak dikirim tetap. */
export type ProposalSettingsEdit = Partial<{ modeHarga: PriceMode; showTkdn: boolean; showLink: boolean; showHargaTayang: boolean }>;
export type StockEdit = { id: string; statusStok: StockStatus; indentHari: number | "" };

/** Margin dan fee satu barang (persen dari HPP + ongkir); "" = kosong. Margin terisi menggantikan harga jual satuan manual; harga jual satuan manual menggantikan margin. */
export type FeeEdit = { id: string; marginPct: number | ""; feeDinasPct: number | ""; feeSalesPct: number | ""; feeLeaderSalesPct: number | ""; hargaJualSatuan: number | ""; hargaJualTermasukPpn: boolean };

export type ApprovalEdit =
  | { kind: "item"; item: ItemEdit }
  | { kind: "offers"; offers: OfferEdit[]; settings: ProposalSettingsEdit; statuses: StockEdit[] }
  | { kind: "terms"; terms: string[] }
  | { kind: "feeMargin"; items: FeeEdit[] }
  | { kind: "ongkir"; items: { id: string; ongkir: number }[] }
  | { kind: "altShow"; id: string; index: number; show: boolean }
  | { kind: "final"; statusAkhir: string };

/**
 * Status akhir otomatis dari status approval tiap barang (barang Cancel oleh admin diabaikan):
 * semua Revisi/Cancel/Hold -> REVISI/CANCEL/HOLD; semua barang Done dan Approve -> RILIS SPH; minimal satu Done dan Approve -> PARTIAL SPH;
 * selain itu kosong. SPH hanya bisa terbit bila ada barang Done.
 */
export function deriveFinalStatus(items: ReadonlyArray<{ statusApprovalItem?: unknown; statusBarangAdmin?: unknown }>): string {
  const lower = (v: unknown) => String(v ?? "").trim().toLowerCase();
  const live = items.filter((it) => lower(it.statusBarangAdmin) !== "cancel");
  if (live.length === 0) return "";
  const approvals = live.map((it) => lower(it.statusApprovalItem));
  for (const [state, final] of [["revisi", "REVISI"], ["cancel", "CANCEL"], ["hold", "HOLD"]] as const) {
    if (approvals.every((a) => a === state)) return final;
  }
  // Hanya barang yang Done dan di-Approve yang bisa masuk SPH; ada barang belum Done -> PARTIAL.
  const ready = live.filter((it) => lower(it.statusApprovalItem) === "approve" && lower(it.statusBarangAdmin) === "done").length;
  if (ready === 0) return "";
  return ready === live.length ? "RILIS SPH" : "PARTIAL SPH";
}

/** Pilihan Status Akhir di halaman approval QMS. */
export const QMS_FINAL_STATUSES = ["RILIS SPH", "PARTIAL SPH", "REVISI", "CANCEL", "HOLD"] as const;

/** Usulan sales tidak lewat Admin Specialist, jadi status usulannya mengikuti status akhir dari Leader. */
export const PROPOSAL_STATUS_BY_FINAL: Record<string, string> = {
  "RILIS SPH": "Done",
  "PARTIAL SPH": "Done",
  REVISI: "Revisi",
  CANCEL: "Cancel",
  HOLD: "Hold",
};

/** Nilai status akhir yang diterima: pilihan QMS, atau nilai parameter status_akhir lama (card Approval non-QMS). */
export const isFinalStatus = (value: string) =>
  (QMS_FINAL_STATUSES as readonly string[]).includes(value) ||
  ["rilis kontrak", "barang terkirim ke user", "terbit bast"].some((s) => value.toLowerCase().includes(s));


type Parsed = { ok: true; value: ApprovalEdit } | { ok: false; error: string };

const record = (v: unknown): Record<string, unknown> =>
  v && typeof v === "object" ? (v as Record<string, unknown>) : {};
const fail = (error: string) => ({ ok: false as const, error });

/** Body berisi `item` (barang request), `offers` (harga penawaran usulan sales), `terms` (T&C surat penawaran), atau `statusAkhir`. */
export function parseApprovalEdit(body: unknown): Parsed {
  const raw = record(body);

  if (typeof raw.statusAkhir === "string") {
    const statusAkhir = raw.statusAkhir.trim();
    if (statusAkhir && !isFinalStatus(statusAkhir)) return fail("Status akhir tidak dikenali");
    return { ok: true, value: { kind: "final", statusAkhir } };
  }

  if (raw.altShow !== undefined) {
    const { id, index, show } = record(raw.altShow);
    if (!id || !Number.isInteger(index) || Number(index) < 0 || typeof show !== "boolean") return fail("Produk alternatif tidak dikenali");
    return { ok: true, value: { kind: "altShow", id: String(id), index: Number(index), show } };
  }

  if (raw.feeMargin !== undefined) {
    const input = record(raw.feeMargin);
    const read = (v: unknown): number | "" | null => {
      if (v === "" || v == null) return "";
      const n = Number(v);
      return Number.isFinite(n) && n >= 0 && n < 100 ? n : null;
    };
    if (!Array.isArray(input.items)) return fail("Daftar barang tidak valid");
    const items: FeeEdit[] = [];
    for (const entry of input.items) {
      const e = record(entry);
      if (!e.id) return fail("Barang tidak dikenali");
      const row = { marginPct: read(e.margin), feeDinasPct: read(e.feeDinasPct), feeSalesPct: read(e.feeSalesPct), feeLeaderSalesPct: read(e.feeLeaderSalesPct) };
      const hargaJualSatuan = e.hargaJualSatuan === "" || e.hargaJualSatuan == null ? "" : Number(e.hargaJualSatuan);
      if (hargaJualSatuan !== "" && (!Number.isFinite(hargaJualSatuan) || hargaJualSatuan < 0)) return fail("Harga Jual Satuan harus berupa angka 0 atau lebih");
      for (const [k, label] of [["feeDinasPct", "Insentif 1"], ["feeSalesPct", "Insentif 2"], ["feeLeaderSalesPct", "Insentif 3"], ["marginPct", "Margin"]] as const) {
        if (row[k] === null) return fail(`${label} harus berupa persentase 0 sampai kurang dari 100`);
      }
      items.push({ id: String(e.id), ...(row as Pick<FeeEdit, "marginPct" | "feeDinasPct" | "feeSalesPct" | "feeLeaderSalesPct">), hargaJualSatuan, hargaJualTermasukPpn: e.hargaJualTermasukPpn === true });
    }
    return { ok: true, value: { kind: "feeMargin", items } };
  }

  if (raw.ongkir !== undefined) {
    if (!Array.isArray(raw.ongkir) || raw.ongkir.length === 0) return fail("Daftar ongkir tidak valid");
    const items: { id: string; ongkir: number }[] = [];
    for (const entry of raw.ongkir) {
      const { id, ongkir } = record(entry);
      if (!id) return fail("Barang tidak dikenali");
      if (typeof ongkir !== "number" || !Number.isFinite(ongkir) || ongkir < 0) return fail("Ongkir harus berupa angka 0 atau lebih");
      items.push({ id: String(id), ongkir });
    }
    return { ok: true, value: { kind: "ongkir", items } };
  }

  if (Array.isArray(raw.terms)) {
    const terms = raw.terms.map((t) => String(t ?? "").trim()).filter(Boolean);
    if (terms.length > MAX_TERMS) return fail(`Term & Condition maksimal ${MAX_TERMS} butir`);
    if (terms.some((t) => t.length > MAX_TERM_LENGTH)) return fail(`Satu butir Term & Condition maksimal ${MAX_TERM_LENGTH} karakter`);
    return { ok: true, value: { kind: "terms", terms } };
  }

  if (Array.isArray(raw.offers)) {
    const offers: OfferEdit[] = [];
    for (const entry of raw.offers) {
      const { id, harga } = record(entry);
      const value = Number(harga);
      if (!id) return fail("Barang tidak dikenali");
      if (!Number.isFinite(value) || value <= 0) return fail("Harga penawaran harus lebih dari 0");
      offers.push({ id: String(id), harga: value });
    }

    const rawSettings = record(raw.settings);
    const settings: ProposalSettingsEdit = {};
    if (rawSettings.modeHarga !== undefined) {
      if (rawSettings.modeHarga !== "srp" && rawSettings.modeHarga !== "partner" && rawSettings.modeHarga !== "b2c") return fail("Mode harga tidak dikenali");
      settings.modeHarga = rawSettings.modeHarga;
    }
    for (const key of ["showTkdn", "showLink", "showHargaTayang"] as const) {
      if (rawSettings[key] !== undefined) settings[key] = rawSettings[key] === true;
    }

    const statuses: StockEdit[] = [];
    for (const entry of Array.isArray(raw.statuses) ? raw.statuses : []) {
      const { id, statusStok, indentHari } = record(entry);
      if (!id) return fail("Barang tidak dikenali");
      if (!(STOCK_STATUSES as readonly string[]).includes(String(statusStok))) return fail("Status barang tidak dikenali");
      const days = Number(indentHari);
      if (statusStok === "Indent" && !(days > 0)) return fail("Lama indent (hari) wajib diisi");
      statuses.push({ id: String(id), statusStok: statusStok as StockStatus, indentHari: statusStok === "Indent" ? days : "" });
    }

    if (offers.length + statuses.length + Object.keys(settings).length === 0) return fail("Tidak ada perubahan");
    return { ok: true, value: { kind: "offers", offers, settings, statuses } };
  }

  const input = record(raw.item);
  if (!input.id) return fail("Barang tidak dikenali");
  const item: ItemEdit = {
    id: String(input.id),
    catatanAdminItem: String(input.catatanAdminItem ?? "").trim(),
    paguPerItem: "",
    hargaTayang: "",
    realisasiPengajuan: "",
  };
  for (const field of Object.keys(TEXT_FIELDS) as TextField[]) {
    const raw = input[field];
    if (raw === undefined || raw === null) continue;
    const rule: { label: string; max: number; url?: boolean; options?: readonly string[] } = TEXT_FIELDS[field];
    const text = field === "sudahTermasukPajak" ? taxOption(String(raw).trim()) || String(raw).trim() : String(raw).trim();
    if (text.length > rule.max) return fail(`${rule.label} terlalu panjang`);
    if (rule.options && !rule.options.includes(text)) return fail(`${rule.label} tidak dikenali`);
    if (rule.url && text && !/^https?:\/\//i.test(text)) return fail(`${rule.label} harus diawali http:// atau https://`);
    item[field] = text;
  }
  if (input.vendorAlternatif !== undefined) item.vendorAlternatif = cleanAltVendors(input.vendorAlternatif);
  if (input.produkAlternatif !== undefined) item.produkAlternatif = cleanAltProducts(input.produkAlternatif);
  for (const field of Object.keys(NUMBER_FIELDS) as NumberField[]) {
    const value = input[field];
    if (value === "" || value === null || value === undefined) continue;
    const number = Number(value);
    if (!Number.isFinite(number) || number < 0) {
      return fail(`${NUMBER_FIELDS[field]} harus berupa angka 0 atau lebih`);
    }
    item[field] = number;
  }
  for (const field of Object.keys(CLEARABLE_FIELDS) as ClearableField[]) {
    const value = input[field];
    if (value === undefined || value === null) continue;
    const number = value === "" ? "" : Number(value);
    const rule: { label: string; pct?: boolean } = CLEARABLE_FIELDS[field];
    if (number !== "" && (!Number.isFinite(number) || number < 0 || (rule.pct && number >= 100))) {
      return fail(rule.pct ? `${rule.label} harus berupa persentase 0 sampai kurang dari 100` : `${rule.label} harus berupa angka 0 atau lebih`);
    }
    item[field] = number;
  }
  return { ok: true, value: { kind: "item", item } };
}

/** Catatan riwayat: hanya isian yang nilainya berubah. */
export function describeItemEdit(before: Record<string, unknown>, edit: ItemEdit): string[] {
  const show = (v: unknown) => (v === "" || v === null || v === undefined ? "-" : Number(v).toLocaleString("id-ID"));
  const changes = (Object.keys(NUMBER_FIELDS) as NumberField[])
    .filter((field) => edit[field] !== undefined && show(before[field]) !== show(edit[field]))
    .map((field) => `${NUMBER_FIELDS[field]} ${show(before[field])} -> ${show(edit[field])}`);
  for (const field of Object.keys(CLEARABLE_FIELDS) as ClearableField[]) {
    const next = edit[field];
    if (next !== undefined && show(before[field]) !== show(next)) changes.push(`${CLEARABLE_FIELDS[field].label} ${show(before[field])} -> ${show(next)}`);
  }
  for (const field of Object.keys(TEXT_FIELDS) as TextField[]) {
    const next = edit[field];
    if (next === undefined || String(before[field] ?? "").trim() === next) continue;
    changes.push(field === "spesifikasi" || field === "spesifikasiAdmin" || field === "feedbackLeader" ? `${TEXT_FIELDS[field].label} diubah` : `${TEXT_FIELDS[field].label} ${before[field] || "-"} -> ${next || "-"}`);
  }
  if (edit.vendorAlternatif && JSON.stringify(cleanAltVendors(before.vendorAlternatif)) !== JSON.stringify(edit.vendorAlternatif)) changes.push("Vendor alternatif diubah");
  if (edit.produkAlternatif && JSON.stringify(cleanAltProducts(before.produkAlternatif)) !== JSON.stringify(edit.produkAlternatif)) changes.push("Produk alternatif diubah");
  if (String(before.catatanAdminItem ?? "").trim() !== edit.catatanAdminItem) changes.push("Catatan diubah");
  return changes;
}
