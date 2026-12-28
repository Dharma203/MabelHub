"use client";

import { Copy, ChevronDown, ChevronRight, Plus, X } from "lucide-react";
import { Fragment, useEffect, useState } from "react";
import type { StylesConfig } from "react-select";

import { Modal } from "@/components/ui/modal";
import { ProductPhotoThumb } from "@/components/ui/product-photo-thumb";
import SearchableSelect from "@/components/ui/SearchableSelect";
import { ThousandsInput } from "@/components/ui/thousands-input";
import { ITEM_APPROVAL_STATUSES } from "@/lib/approval-edit";
import { normalizeBrandKey } from "@/lib/eproc-product-fields";
import { computeFeeMargin, nilaiTerimaOf } from "@/lib/fee-margin";
import { PPN_PCT, TAX_ADD, TAX_OPTIONS, taxOption, actualTotal, idr, withCurrentOption, type AltProduct, type AltVendor, type QmsRequestItem } from "@/lib/qms-tasks";
import { categoryLabel } from "@/lib/roles";

export type BrandPhotos = { full: Record<string, string>; thumb: Record<string, string> };

const ITEM_STATUSES = ["Todo", "Progress", "Revisi", "Hold", "Cancel", "Done"];
const STATUS_CLASS: Record<string, string> = { Todo: "todo", Progress: "progress", Revisi: "revisi", Hold: "pending", Cancel: "cancelled", Done: "completed" };
const APPROVAL_CLASS: Record<string, string> = { Approve: "completed", Revisi: "progress", Hold: "pending", Cancel: "cancelled" };

/** Samakan dropdown searchable dengan `.qms .field select` (menu dirender di body, jadi var CSS portal tidak tersedia: pakai hex). */
export const SELECT_STYLES: StylesConfig = {
  control: (b, st) => ({
    ...b,
    minHeight: 38,
    borderRadius: 7,
    borderColor: st.isFocused ? "#2468a8" : "#e2e8f0",
    boxShadow: "none",
    backgroundColor: st.isDisabled ? "#f1f5f9" : "#fff",
    cursor: st.isDisabled ? "default" : "default",
    opacity: 1,
    "&:hover": { borderColor: st.isFocused ? "#2468a8" : "#e2e8f0" },
  }),
  valueContainer: (b) => ({ ...b, padding: "2px 10px" }),
  singleValue: (b, st) => ({ ...b, color: st.isDisabled ? "#64748b" : "#081a33", fontSize: 12 }),
  input: (b) => ({ ...b, color: "#081a33", margin: 0, padding: 0, fontSize: 12 }),
  placeholder: (b) => ({ ...b, color: "#94a3b8", fontSize: 12, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }),
  indicatorSeparator: () => ({ display: "none" }),
  dropdownIndicator: (b) => ({ ...b, color: "#64748b", padding: "0 8px" }),
  clearIndicator: (b) => ({ ...b, color: "#64748b", padding: "0 4px" }),
  menu: (b) => ({ ...b, borderRadius: 7, border: "1px solid #e2e8f0", boxShadow: "0 8px 24px rgba(15,43,79,.12)", overflow: "hidden", fontSize: 12 }),
  menuPortal: (b) => ({ ...b, zIndex: 99999 }),
  option: (b, st) => ({
    ...b,
    fontSize: 12,
    padding: "8px 10px",
    color: st.isSelected ? "#fff" : "#081a33",
    backgroundColor: st.isSelected ? "#2468a8" : st.isFocused ? "#f1f5f9" : "transparent",
    "&:active": { backgroundColor: "#2468a8", color: "#fff" },
  }),
  noOptionsMessage: (b) => ({ ...b, fontSize: 12 }),
};

const PILL: Record<string, [string, string]> = {
  todo: ["#986312", "#fff5df"],
  progress: ["#3730a3", "#eef0fd"],
  revisi: ["#9a3412", "#ffedd5"],
  partial: ["#6b21a8", "#f3e8ff"],
  pending: ["#475569", "#eef2f6"],
  completed: ["#19765a", "#eaf7f2"],
  cancelled: ["#a63d3d", "#fdeeee"],
};

/** Pill status berwarna; menu pilihannya memakai tampilan yang sama dengan dropdown vendor. */
function StatusSelect({ id, label, value, options, tone, disabled, placeholder, onChange }: {
  id: string;
  label: string;
  value: string;
  options: readonly string[];
  tone: string;
  disabled: boolean;
  placeholder?: string;
  onChange: (v: string) => void;
}) {
  const [fg, bg] = PILL[tone] ?? PILL.pending;
  const styles: StylesConfig = {
    ...SELECT_STYLES,
    control: (b, st) => ({
      ...b,
      minHeight: 32,
      height: 32,
      border: 0,
      borderRadius: 999,
      backgroundColor: bg,
      boxShadow: st.isFocused ? "0 0 0 2px #2468a8" : "none",
      cursor: disabled ? "default" : "pointer",
      opacity: disabled ? 0.7 : 1,
    }),
    valueContainer: (b) => ({ ...b, padding: "0 4px 0 14px" }),
    singleValue: (b) => ({ ...b, color: fg, fontSize: 12, fontWeight: 700 }),
    placeholder: (b) => ({ ...b, color: fg, fontSize: 12, fontWeight: 700 }),
    dropdownIndicator: (b) => ({ ...b, color: fg, padding: "0 8px" }),
    container: (b) => ({ ...b, width: 112 }),
  };
  return (
    <SearchableSelect
      instanceId={id}
      inputId={id}
      aria-label={label}
      isDisabled={disabled}
      isSearchable={false}
      styles={styles}
      value={value}
      onChange={onChange}
      placeholder={placeholder}
      options={options.map((o) => ({ value: o, label: o }))}
    />
  );
}

const Req = () => <span className="req" aria-hidden="true"> *</span>;

const actual = (x: Parameters<typeof actualTotal>[0], instalasi = false) => {
  const total = actualTotal(x, instalasi);
  return total === "" ? "-" : idr(total);
};

const product = (a: unknown, b: unknown) => (a === "" || a == null || b === "" || b == null ? "-" : idr(Number(a) * Number(b)));

/** Input angka dengan pemisah ribuan; nilai yang dikirim tetap angka. */
function NumberInput({ id, value, disabled, onChange }: { id: string; value: number | string; disabled: boolean; onChange: (v: number | "") => void }) {
  return (
    <ThousandsInput id={id} disabled={disabled} value={value === "" || !Number.isFinite(Number(value)) ? "" : Number(value)} onValueChange={onChange} />
  );
}

type TaxPatch = { sudahTermasukPajak?: string };

/** "Sudah Termasuk Pajak?"; bila TAX_ADD, PPN 11% dari harga penawaran ditambahkan ke Total HPP. Isi di dalam `.form-grid`. */
function TaxFields({ harga, keyId, sudah, required, disabled, onChange }: {
  keyId: string;
  harga: unknown;
  sudah: string;
  required: boolean;
  disabled: boolean;
  onChange: (patch: TaxPatch) => void;
}) {
  const pajak = taxOption(sudah);
  const ppn = pajak === TAX_ADD ? Math.round(((Number(harga) || 0) * PPN_PCT) / 100) : 0;
  return (
    <div className="field">
      <label htmlFor={`spj-${keyId}`}>Sudah Termasuk Pajak?{required ? <Req /> : null}</label>
      <div className="rs-wrap">
        <SearchableSelect
          instanceId={`spj-${keyId}`}
          inputId={`spj-${keyId}`}
          isDisabled={disabled}
          isSearchable={false}
          styles={SELECT_STYLES}
          value={pajak}
          onChange={(v) => onChange({ sudahTermasukPajak: v })}
          placeholder="Belum dipilih"
          options={TAX_OPTIONS.map((o) => ({ value: o, label: o }))}
        />
      </div>
      {hint(pajak === TAX_ADD ? `PPN ${PPN_PCT}% ditambahkan: ${idr(ppn)} per unit` : pajak === "Sudah" ? "Harga penawaran sudah memuat PPN, tidak ditambah" : pajak ? "PPN tidak ditambahkan" : "Pilih status pajak harga penawaran")}
    </div>
  );
}

type InstallPatch = { sudahTermasukInstalasi?: string; biayaInstalasi?: number | ""; sudahTermasukPajakInstalasi?: string; pajakInstalasi?: number | "" };

/** Khusus Elektronik Instalasi: "Sudah Termasuk Biaya Instalasi?" dan, bila Belum, Biaya Instalasi (Rp). */
function InstallFields({ keyId, sudah, biaya, pajakSudah, pajak, required, disabled, onChange }: {
  keyId: string;
  sudah: string;
  biaya: number | string;
  pajakSudah: string;
  pajak: number | string;
  required: boolean;
  disabled: boolean;
  onChange: (patch: InstallPatch) => void;
}) {
  const R = required ? <Req /> : null;
  // Yang disimpan nominal; persen dihitung dari biaya instalasi, jadi mengisi salah satu mengisi yang lain.
  const dasar = Number(biaya) || 0;
  const nominal = pajak === "" || !Number.isFinite(Number(pajak)) ? "" : Number(pajak);
  const persen = nominal === "" || !dasar ? "" : Math.round((nominal / dasar) * 10000) / 100;
  return (
    <>
      <div className="field">
        <label htmlFor={`sti-${keyId}`}>Sudah Termasuk Biaya Instalasi?{R}</label>
        <div className="rs-wrap">
          <SearchableSelect
            instanceId={`sti-${keyId}`}
            inputId={`sti-${keyId}`}
            isDisabled={disabled}
            isSearchable={false}
            styles={SELECT_STYLES}
            value={sudah}
            onChange={(v) => onChange({ sudahTermasukInstalasi: v, ...(v !== "Belum" && { biayaInstalasi: "", sudahTermasukPajakInstalasi: "", pajakInstalasi: "" }) })}
            placeholder="Belum dipilih"
            options={["Sudah", "Belum"].map((o) => ({ value: o, label: o }))}
          />
        </div>
      </div>
      {sudah === "Belum" && (
        <div className="field">
          <label htmlFor={`bi-${keyId}`}>Biaya Instalasi (Rp){R}</label>
          <NumberInput id={`bi-${keyId}`} disabled={disabled} value={biaya} onChange={(v) => onChange({ biayaInstalasi: v })} />
        </div>
      )}
      {sudah === "Belum" && (
        <div className="field">
          <label htmlFor={`spi-${keyId}`}>Instalasi Sudah Termasuk Pajak?{R}</label>
          <div className="rs-wrap">
            <SearchableSelect
              instanceId={`spi-${keyId}`}
              inputId={`spi-${keyId}`}
              isDisabled={disabled}
              isSearchable={false}
              styles={SELECT_STYLES}
              value={pajakSudah}
              onChange={(v) => onChange({ sudahTermasukPajakInstalasi: v, ...(v !== "Belum" && { pajakInstalasi: "" }) })}
              placeholder="Belum dipilih"
              options={["Sudah", "Belum"].map((o) => ({ value: o, label: o }))}
            />
          </div>
        </div>
      )}
      {sudah === "Belum" && pajakSudah === "Belum" && (
        <div className="field-pair" style={{ gridTemplateColumns: "minmax(0,3fr) minmax(0,1fr)" }}>
          <div className="field">
            <label htmlFor={`pir-${keyId}`}>Pajak Instalasi (Rp)</label>
            <NumberInput id={`pir-${keyId}`} disabled={disabled} value={nominal} onChange={(v) => onChange({ pajakInstalasi: v })} />
          </div>
          <div className="field">
            <label htmlFor={`pip-${keyId}`}>Pajak Instalasi (%)</label>
            <input id={`pip-${keyId}`} type="number" inputMode="decimal" min={0} step="any" disabled={disabled || !dasar} value={persen} onChange={(e) => onChange({ pajakInstalasi: e.target.value === "" ? "" : Math.round((dasar * Number(e.target.value)) / 100) })} />
            {!dasar && hint("Isi Biaya Instalasi dahulu")}
          </div>
        </div>
      )}
    </>
  );
}

type MarginPatch = Partial<Record<"ongkir" | "marginPct" | "feeDinasPct" | "feeSalesPct" | "feeLeaderSalesPct" | "hargaJualSatuan", number | "">>;

/** Ongkir (Rp), Margin, serta Insentif 1 s.d. 3; dipakai barang utama dan produk alternatif. */
type MarginKey = "marginPct" | "feeDinasPct" | "feeSalesPct" | "feeLeaderSalesPct";
type MarginView = Record<MarginKey, { rp: string; hint: string }> & { hppHint: string; saleHint: string; marginShown: number | ""; unit: number | ""; unitHint: string };

const GroupTitle = ({ children }: { children: React.ReactNode }) => (
  <div style={{ gridColumn: "1 / -1", fontWeight: 600, fontSize: 13, marginTop: 8, paddingTop: 12, borderTop: "1px solid var(--line, #e5e7eb)" }}>{children}</div>
);

const hint = (t: string) => <small className="mut" style={{ display: "block", marginTop: 4 }}>{t}</small>;

/** Ongkir (Rp) serta Margin, Insentif 1 s.d. 3; semua angka diisi manual, keterangan kecil menjelaskan asal hitungannya. */
function OngkirField({ keyId, value, disabled, onChange }: { keyId: string; value: number | string; disabled: boolean; onChange: (v: number | "") => void }) {
  return (
    <div className="field">
      <label htmlFor={`og-${keyId}`}>Ongkir (Rp)</label>
      <NumberInput id={`og-${keyId}`} disabled={disabled} value={value} onChange={onChange} />
      {hint("Menambah biaya: Total HPP + ongkir")}
    </div>
  );
}

function MarginFields({ keyId, item, view, off, onChange, children }: {
  keyId: string;
  item: Partial<Record<"ongkir" | MarginKey, number | string>>;
  view: MarginView;
  off: (f: Field) => boolean;
  onChange: (patch: MarginPatch) => void;
  /** Total HPP, tampil tepat setelah Ongkir. */
  children: React.ReactNode;
}) {
  const pctInput = (f: MarginKey, id: string) => (
    <input id={id} type="number" inputMode="decimal" min={0} max={99.99} step="any" disabled={off(f)} value={item[f] ?? ""} onChange={(e) => onChange({ [f]: e.target.value === "" ? "" : Number(e.target.value) })} />
  );
  return (
    <>
      {children}
      <GroupTitle>Insentif dan margin</GroupTitle>
      {([["feeDinasPct", "Insentif 1", "fd"], ["feeSalesPct", "Insentif 2", "fs"], ["feeLeaderSalesPct", "Insentif 3", "fl"], ["marginPct", "Margin", "mg"]] as const).map(([f, label, pre]) => (
        <div className="field-pair" style={{ gridTemplateColumns: "minmax(0,1fr) minmax(0,3fr)" }} key={f}>
          <div className="field">
            <label htmlFor={`${pre}-${keyId}`}>{label} (%)</label>
            {f === "marginPct"
              ? <input id={`${pre}-${keyId}`} type="number" inputMode="decimal" min={0} max={99.99} step="any" disabled={off(f)} value={view.marginShown} onChange={(e) => onChange({ marginPct: e.target.value === "" ? "" : Number(e.target.value), hargaJualSatuan: "" })} />
              : pctInput(f, `${pre}-${keyId}`)}
          </div>
          <div className="field">
            <label>{label} (Rp)</label>
            <div className="readonly-value">{view[f].rp}</div>
            {hint(view[f].hint)}
          </div>
        </div>
      ))}
    </>
  );
}

/** Daftar vendor alternatif (maks 5) untuk satu barang atau satu produk alternatif. */
function AltVendorList({ keyId, alts, onChange, company, vendors, required, vendorOff, hargaOff, qtyOff, taxOff, off, viewOf, sale, received }: {
  keyId: string;
  alts: AltVendor[];
  onChange: (alts: AltVendor[]) => void;
  company: string;
  vendors: Record<string, string[]>;
  required: boolean;
  vendorOff: boolean;
  hargaOff: boolean;
  qtyOff: boolean;
  taxOff: boolean;
  off: (f: Field) => boolean;
  viewOf: (x: AltVendor) => MarginView;
  sale: (x: AltVendor) => string;
  received: (x: AltVendor) => string;
}) {
  const R = required ? <Req /> : null;
  const update = (k: number, patch: Partial<AltVendor>) => onChange(alts.map((a, n) => (n === k ? { ...a, ...patch } : a)));
  return (
    <>
      {alts.map((a, k) => (
        <div className="item-alt" key={k}>
          <div className="item-alt-head">
            <p className="item-col-title">Vendor Alternatif {k + 1}</p>
            <button type="button" className="item-alt-remove" aria-label={`Hapus vendor alternatif ${k + 1}`} title="Hapus vendor alternatif" disabled={vendorOff} onClick={() => onChange(alts.filter((_, n) => n !== k))}>
              <X className="size-4" aria-hidden />
            </button>
          </div>
          <div className="form-grid">
            <div className="field">
              <label htmlFor={`va-${keyId}-${k}`}>Vendor / Supplier{R}</label>
              <div className="rs-wrap">
                <SearchableSelect
                  instanceId={`va-${keyId}-${k}`}
                  inputId={`va-${keyId}-${k}`}
                  isDisabled={vendorOff || !company}
                  isClearable
                  styles={SELECT_STYLES}
                  noOptionsMessage={() => "Vendor tidak ditemukan"}
                  value={a.vendor ?? ""}
                  onChange={(v) => update(k, { vendor: v })}
                  placeholder={company ? "Cari vendor" : "Pilih bendera dahulu"}
                  options={withCurrentOption(vendors[company] ?? [], a.vendor).map((v) => ({ value: v, label: v }))}
                />
              </div>
            </div>
            <div className="field">
              <label htmlFor={`lpa-${keyId}-${k}`}>Link Pembelian</label>
              <input id={`lpa-${keyId}-${k}`} type="url" placeholder="https://" disabled={off("linkPembelian")} value={a.linkPembelian ?? ""} onChange={(e) => update(k, { linkPembelian: e.target.value })} />
            </div>
            <div className="field-pair">
            <div className="field">
              <label htmlFor={`ha-${keyId}-${k}`}>Harga Penawaran (Per Item){R}</label>
              <NumberInput id={`ha-${keyId}-${k}`} disabled={hargaOff} value={a.hargaPenawaran ?? ""} onChange={(v) => update(k, { hargaPenawaran: v })} />
            </div>
            <div className="field">
              <label htmlFor={`ra-${keyId}-${k}`}>Realisasi (Qty){R}</label>
              <NumberInput id={`ra-${keyId}-${k}`} disabled={qtyOff} value={a.realisasiPengajuan ?? ""} onChange={(v) => update(k, { realisasiPengajuan: v })} />
            </div>
            </div>
            <TaxFields keyId={`${keyId}-${k}`} harga={a.hargaPenawaran} sudah={a.sudahTermasukPajak ?? ""} required={required} disabled={taxOff} onChange={(patch) => update(k, patch)} />
            <MarginFields keyId={`${keyId}-${k}`} item={a} view={viewOf(a)} off={off} onChange={(patch) => update(k, patch)}>
              <div className="field">
                <label>Total HPP</label>
                <div className="readonly-value">{actual(a)}</div>
                {hint(viewOf(a).hppHint)}
              </div>
            </MarginFields>
            <GroupTitle>Harga jual</GroupTitle>
            <div className="form-grid four" style={{ gridColumn: "1 / -1" }}>
              <div className="field">
                <label htmlFor={`hja-${keyId}-${k}`}>Harga Jual Satuan</label>
                <NumberInput id={`hja-${keyId}-${k}`} disabled={off("hargaJualSatuan")} value={viewOf(a).unit} onChange={(v) => update(k, { hargaJualSatuan: v, marginPct: "" })} />
                {hint(viewOf(a).unitHint)}
              </div>
              <OngkirField keyId={`${keyId}-${k}`} value={a.ongkir ?? ""} disabled={off("ongkir")} onChange={(v) => update(k, { ongkir: v })} />
              <div className="field">
                <label>Total Harga Jual</label>
                <div className="readonly-value">{sale(a)}</div>
                {hint(viewOf(a).saleHint)}
              </div>
              <div className="field">
                <label>Nilai Terima</label>
                <div className="readonly-value">{received(a)}</div>
                {hint(`Total harga jual ÷ 1,11 × 0,985`)}
              </div>
            </div>
          </div>
        </div>
      ))}
      {alts.length < 5 && (
        <button type="button" className="secondary-button item-alt-add" disabled={vendorOff} onClick={() => onChange([...alts, {}])}>
          <Plus className="size-4" aria-hidden /> Tambah Vendor Alternatif
        </button>
      )}
    </>
  );
}

type Field = "spesifikasi" | "hargaTayang" | "perusahaanAdminItem" | "vendorAdminItem" | "realisasiPengajuan" | "hargaPenawaran" | "linkInaproc" | "linkEcom" | "tayangInaprocAdmin" | "catatanAdminItem" | "paguPerItem" | "statusBarangAdmin" | "statusApprovalItem" | "feedbackLeader" | "hargaTayangAdmin" | "linkInaprocAdmin" | "linkEcomAdmin" | "spesifikasiAdmin" | "merekAdmin" | "sudahTermasukPajak" | "sudahTermasukInstalasi" | "biayaInstalasi" | "sudahTermasukPajakInstalasi" | "pajakInstalasi" | "linkPembelian" | "ongkir" | "marginPct" | "feeDinasPct" | "feeSalesPct" | "feeLeaderSalesPct" | "hargaJualSatuan";

/**
 * Tabel Product Details + form accordion per barang, dipakai Admin Spesialisasi dan Leader
 * supaya tampilannya sama. Field yang tidak ada di `canEdit` tampil terkunci.
 */
export function ProductDetailsTable({
  items,
  showCategory = false,
  openItem,
  onToggle,
  locked,
  busy,
  value,
  setField,
  canEdit,
  onStatus,
  showApprovalStatus = false,
  onApprovalStatus,
  companies,
  vendors,
  loadVendors,
  photos,
  photoBusy,
  onPickPhoto,
  adminPhotos,
  onPickAdminPhoto,
  onAddVendor,
  getAlts,
  setAlts,
  getProducts,
  setProducts,
  onSaveProducts,
  hideVendorPrice,
  salesBendera,
  footer,
}: {
  items: QmsRequestItem[];
  showCategory?: boolean;
  openItem: string | null;
  onToggle: (id: string) => void;
  /** Task belum dibuka (Masuk): semua isian terkunci. */
  locked: boolean;
  busy: boolean;
  value: (id: string, field: Field, fallback: unknown) => string | number;
  setField: (id: string, patch: Partial<Record<Field, string | number | boolean>>) => void;
  canEdit: (field: Field) => boolean;
  /** Tanpa ini dropdown status hanya baca. */
  onStatus?: (id: string, status: string) => void;
  /** Kolom Status Approval (Leader); tanpa `onApprovalStatus` dropdown-nya hanya baca. */
  showApprovalStatus?: boolean;
  onApprovalStatus?: (id: string, status: string) => void;
  companies: string[];
  vendors: Record<string, string[]>;
  loadVendors: (company: string) => void;
  photos: BrandPhotos;
  photoBusy: string;
  /** Tanpa ini foto hanya bisa dilihat. */
  onPickPhoto?: (brand: string, label: string) => void;
  /** Foto produk yang diunggah Admin Spesialisasi, terpisah dari foto Sales. */
  adminPhotos?: BrandPhotos;
  onPickAdminPhoto?: (brand: string, label: string) => void;
  /** Tanpa ini tombol + (vendor baru) tidak tampil. */
  onAddVendor?: (id: string, company: string, itemCategory: string) => void;
  /** Vendor alternatif (opsional); tanpa keduanya bagian ini tidak tampil. */
  getAlts?: (id: string, item: QmsRequestItem) => AltVendor[];
  setAlts?: (id: string, alts: AltVendor[]) => void;
  /** Produk alternatif (opsional); tanpa keduanya section ini tidak tampil. */
  getProducts?: (id: string, item: QmsRequestItem) => AltProduct[];
  setProducts?: (id: string, products: AltProduct[]) => void;
  /** Simpan produk alternatif ke server saat tombol Simpan di popup; true bila berhasil. */
  onSaveProducts?: (id: string, products: AltProduct[]) => Promise<boolean>;
  /** Sembunyikan harga vendor Admin Spesialisasi (section Harga Vendor, kolom Vendor/Total di ringkasan Produk Alternatif), mis. untuk Leader Sales. */
  hideVendorPrice?: boolean;
  /** Bendera dari form request Sales; tanpa ini kolom Bendera Sales memakai bendera Admin Spesialisasi. */
  salesBendera?: string;
  footer?: (item: QmsRequestItem, id: string) => React.ReactNode;
}) {
  const [prodModal, setProdModal] = useState<{ id: string; k: number } | null>(null);
  // Merek produk alternatif dipilih dari katalog produk, sama seperti Form Quotation.
  const [brandHint, setBrandHint] = useState("");
  const [savingProd, setSavingProd] = useState(false);
  const [prodError, setProdError] = useState("");
  const [brands, setBrands] = useState<string[]>([]);
  useEffect(() => {
    const c = new AbortController();
    fetch("/api/katalog-produk?limit=1", { cache: "no-store", credentials: "include", signal: c.signal })
      .then((r) => r.json().catch(() => ({})))
      .then((j: { availableBrands?: string[] }) => setBrands(j.availableBrands ?? []))
      .catch(() => null);
    return () => c.abort();
  }, []);
  /** Total Harga Jual satu barang (atau produk alternatif) dari HPP, ongkir, margin, dan fee-nya. */
  const sale = (x: Parameters<typeof computeFeeMargin>[0][number]) => {
    const r = computeFeeMargin([x]);
    return !r.hargaJual ? "-" : idr(r.hargaJual);
  };
  const received = (x: Parameters<typeof computeFeeMargin>[0][number]) => {
    const r = computeFeeMargin([x]);
    return !r.hargaJual ? "-" : idr(nilaiTerimaOf(r.hargaJual));
  };
  const viewOf = (x: Parameters<typeof computeFeeMargin>[0][number]): MarginView => {
    const r = computeFeeMargin([x]);
    const pct = (v: unknown) => `${Number(v) || 0}%`;
    const manual = Number(x.hargaJualSatuan) > 0;
    const qty = Number(x.realisasiPengajuan) || Number(x.qty) || 0;
    const unit = manual ? Number(x.hargaJualSatuan) : r.hargaJual && qty ? Math.round(r.hargaJual / qty) : "";
    const of = (v: unknown) => `${pct(v)} × (HPP + ongkir) ${idr(r.biaya)}`;
    return {
      marginPct: { rp: idr(r.margin), hint: manual ? `harga jual ${idr(r.hargaJual)} − biaya ${idr(r.biaya)} − insentif` : of(x.marginPct) },
      feeDinasPct: { rp: idr(r.feeDinas), hint: of(x.feeDinasPct) },
      feeSalesPct: { rp: idr(r.feeSales), hint: of(x.feeSalesPct) },
      feeLeaderSalesPct: { rp: idr(r.feeLeaderSales), hint: of(x.feeLeaderSalesPct) },
      marginShown: manual ? r.marginPct : (x.marginPct ?? "") as number | "",
      unit: unit as number | "",
      unitHint: manual ? "Diisi manual: margin dihitung balik dari harga ini" : "Terhitung dari margin; isi manual untuk menghitung margin dari harga",
      hppHint: "Harga penawaran × realisasi, ditambah pajak dan instalasi bila belum termasuk",
      saleHint: manual ? "Harga jual satuan × qty" : `HPP + ongkir ${idr(r.biaya)} + margin + insentif`,
    };
  };
  const MARGIN_KEYS = ["realisasiPengajuan", "hargaPenawaran", "sudahTermasukPajak", "sudahTermasukInstalasi", "biayaInstalasi", "sudahTermasukPajakInstalasi", "pajakInstalasi", "ongkir", "marginPct", "feeDinasPct", "feeSalesPct", "feeLeaderSalesPct", "hargaJualSatuan"] as const;
  const withEdits = (id: string, it: QmsRequestItem) => ({ ...it, ...Object.fromEntries(MARGIN_KEYS.map((f) => [f, value(id, f, it[f])])) });
  const cols = (showCategory ? 10 : 9) + (showApprovalStatus ? 1 : 0);
  const head = ["", "No.", ...(showCategory ? ["Kategori"] : []), "Sub Kategori", "Qty", "Pagu per Item", "Total Harga Request", "Total HPP", "Total Harga Jual", "Status Barang", ...(showApprovalStatus ? ["Status Approval"] : [])];
  const off = (f: Field) => locked || !canEdit(f);
  return (
    <div className="table-wrap" tabIndex={0}>
      <table className="stack">
        <thead><tr>{head.map((h, k) => <th key={k}>{h}</th>)}</tr></thead>
        <tbody>
          {items.length === 0 && <tr><td colSpan={cols}>Belum ada barang.</td></tr>}
          {items.map((it, i) => {
            const id = it.id ?? String(i);
            const expanded = openItem === id;
            const company = String(value(id, "perusahaanAdminItem", it.perusahaanAdminItem));
            const vendor = String(value(id, "vendorAdminItem", it.vendorAdminItem));
            const brand = normalizeBrandKey(it.merek ?? "");
            const Chevron = expanded ? ChevronDown : ChevronRight;
            return (
              <Fragment key={id}>
                <tr style={{ cursor: "pointer" }} onClick={() => onToggle(id)}>
                  <td className="expand-col" data-label="">
                    <button type="button" className="link-button" aria-expanded={expanded} aria-label={`${expanded ? "Tutup" : "Buka"} form barang ${i + 1}`} title="Detail barang" onClick={(e) => { e.stopPropagation(); onToggle(id); }}>
                      <Chevron className="size-4" aria-hidden="true" />
                    </button>
                  </td>
                  <td data-label="No.">{i + 1}</td>
                  {showCategory && <td data-label="Kategori">{it.kategori ? categoryLabel(it.kategori) : "-"}</td>}
                  <td data-label="Sub Kategori" data-primary="">{it.subKategori || "-"}</td>
                  <td data-label="Qty">{it.qty ?? "-"}</td>
                  <td data-label="Pagu per Item">{idr(it.paguPerItem)}</td>
                  <td data-label="Total Harga Request">{product(value(id, "paguPerItem", it.paguPerItem), it.qty)}</td>
                  <td data-label="Total HPP">{actual({ realisasiPengajuan: value(id, "realisasiPengajuan", it.realisasiPengajuan), hargaPenawaran: value(id, "hargaPenawaran", it.hargaPenawaran), sudahTermasukPajak: value(id, "sudahTermasukPajak", it.sudahTermasukPajak), sudahTermasukInstalasi: value(id, "sudahTermasukInstalasi", it.sudahTermasukInstalasi), biayaInstalasi: value(id, "biayaInstalasi", it.biayaInstalasi), sudahTermasukPajakInstalasi: value(id, "sudahTermasukPajakInstalasi", it.sudahTermasukPajakInstalasi), pajakInstalasi: value(id, "pajakInstalasi", it.pajakInstalasi) }, it.kategori === "ELEKTRONIK_INSTALASI")}</td>
                  <td data-label="Total Harga Jual">{sale(withEdits(id, it))}</td>
                  <td data-label="Status Barang" onClick={(e) => e.stopPropagation()}>
                    <StatusSelect
                      id={`sb-${id}`}
                      label={`Status barang ${i + 1}`}
                      tone={STATUS_CLASS[String(value(id, "statusBarangAdmin", it.statusBarangAdmin || "Todo"))] ?? "pending"}
                      disabled={locked || busy || !onStatus}
                      value={String(value(id, "statusBarangAdmin", it.statusBarangAdmin || "Todo"))}
                      options={ITEM_STATUSES}
                      onChange={(v) => onStatus?.(id, v)}
                    />
                  </td>
                  {showApprovalStatus && (
                    <td data-label="Status Approval" onClick={(e) => e.stopPropagation()}>
                      {onApprovalStatus ? (
                        <StatusSelect
                          id={`sa-${id}`}
                          label={`Status approval ${i + 1}`}
                          tone={APPROVAL_CLASS[String(value(id, "statusApprovalItem", it.statusApprovalItem ?? ""))] ?? "pending"}
                          disabled={locked || busy}
                          value={String(value(id, "statusApprovalItem", it.statusApprovalItem ?? ""))}
                          options={ITEM_APPROVAL_STATUSES}
                          placeholder="Belum"
                          onChange={(v) => onApprovalStatus(id, v)}
                        />
                      ) : (
                        it.statusApprovalItem ? (
                          <span style={{ display: "inline-flex", alignItems: "center", justifyContent: "center", width: 112, height: 32, borderRadius: 999, fontSize: 12, fontWeight: 700, color: (PILL[APPROVAL_CLASS[it.statusApprovalItem]] ?? PILL.pending)[0], background: (PILL[APPROVAL_CLASS[it.statusApprovalItem]] ?? PILL.pending)[1] }}>{it.statusApprovalItem}</span>
                        ) : "-"
                      )}
                    </td>
                  )}
                </tr>
                {expanded && (
                  <tr className="row-detail">
                    <td colSpan={cols} style={{ whiteSpace: "normal", background: "var(--slate-50, #f8fafc)" }}>
                      <div className="item-expanded">
                      <h3 className="item-banner">Data Sales</h3>
                      <section className="item-section">
                        <h4 className="form-section">Spesifikasi</h4>
                        <div className="form-grid">
                        <div className="field">
                          <label htmlFor={`mk-${id}`}>Merek</label>
                          <input id={`mk-${id}`} disabled value={it.merek ?? ""} readOnly />
                        </div>
                        <div className="field wide">
                          <label htmlFor={`sp-${id}`}>Spesifikasi</label>
                          <textarea id={`sp-${id}`} rows={4} disabled value={String(value(id, "spesifikasi", it.spesifikasi))} onChange={(e) => setField(id, { spesifikasi: e.target.value })} />
                        </div>
                        {canEdit("paguPerItem") && (
                          <div className="field">
                            <label htmlFor={`pg-${id}`}>Pagu per Item (Rp)</label>
                            <NumberInput id={`pg-${id}`} disabled value={value(id, "paguPerItem", it.paguPerItem)} onChange={(v) => setField(id, { paguPerItem: v })} />
                          </div>
                        )}
                        </div>
                      </section>
                      <section className="item-section">
                        <h4 className="form-section">Harga Tayang (Inaproc)</h4>
                        <div className="form-grid five">
                        <div className="field">
                          <label htmlFor={`pt-${id}`}>Bendera</label>
                          <input id={`pt-${id}`} disabled value={salesBendera || company} readOnly />
                        </div>
                        <div className="field">
                          <label htmlFor={`hg-${id}`}>Harga Tayang (Rp)</label>
                          <NumberInput id={`hg-${id}`} disabled value={value(id, "hargaTayang", it.hargaTayang)} onChange={(v) => setField(id, { hargaTayang: v })} />
                        </div>
                        <div className="field">
                          <label htmlFor={`li-${id}`}>Link Inaproc</label>
                          <input id={`li-${id}`} type="url" disabled value={String(value(id, "linkInaproc", it.linkInaproc))} onChange={(e) => setField(id, { linkInaproc: e.target.value })} />
                        </div>
                        <div className="field">
                          <label htmlFor={`le-${id}`}>Link E-Commerce</label>
                          <input id={`le-${id}`} type="url" disabled value={String(value(id, "linkEcom", it.linkEcom))} onChange={(e) => setField(id, { linkEcom: e.target.value })} />
                        </div>
                        <div className="field">
                          <label>Foto Produk</label>
                          <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                            <ProductPhotoThumb full={photos.full[brand]} thumb={photos.thumb[brand]} alt={`foto produk ${it.merek ?? ""}`.trim()} />
                          </div>
                        </div>
                        </div>
                      </section>
                      <h3 className="item-banner">Data Admin Spesialisasi</h3>
                      <section className="item-section">
                        <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                          <h4 className="form-section">Spesifikasi</h4>
                          {!(off("merekAdmin") && off("spesifikasiAdmin")) && (
                            <button type="button" className="secondary-button" title="Isi Merek, Spesifikasi, dan Harga Tayang dengan data dari Sales" onClick={() => {
                              // Data Sales yang kosong tidak menimpa isian Admin.
                              const dariSales = [["merekAdmin", it.merek], ["spesifikasiAdmin", value(id, "spesifikasi", it.spesifikasi)], ["hargaTayangAdmin", value(id, "hargaTayang", it.hargaTayang)]] as const;
                              setField(id, Object.fromEntries(dariSales.filter(([f, v]) => v && !off(f))));
                            }}>
                              <Copy className="size-4" aria-hidden /> Salin data Sales
                            </button>
                          )}
                        </div>
                        <div className="form-grid">
                        <div className="field">
                          <label htmlFor={`mka-${id}`}>Merek</label>
                          <div className="rs-wrap">
                            <SearchableSelect
                              instanceId={`mka-${id}`}
                              inputId={`mka-${id}`}
                              isDisabled={off("merekAdmin")}
                              styles={SELECT_STYLES}
                              noOptionsMessage={() => "Merek tidak ditemukan"}
                              value={String(value(id, "merekAdmin", it.merekAdmin))}
                              onChange={(v) => setField(id, { merekAdmin: v })}
                              placeholder="Pilih atau ketik merek"
                              allowCreate
                              options={withCurrentOption(brands, String(value(id, "merekAdmin", it.merekAdmin))).map((m) => ({ value: m, label: m }))}
                            />
                          </div>
                        </div>
                        <div className="field wide">
                          <label htmlFor={`spa-${id}`}>Spesifikasi<Req /></label>
                          <textarea id={`spa-${id}`} rows={4} disabled={off("spesifikasiAdmin")} value={String(value(id, "spesifikasiAdmin", it.spesifikasiAdmin))} onChange={(e) => setField(id, { spesifikasiAdmin: e.target.value })} />
                        </div>
                        </div>
                      </section>
                      <section className="item-section">
                        <h4 className="form-section">Harga Tayang (Inaproc)</h4>
                        <div className="form-grid five">
                        <div className="field">
                          <label htmlFor={`pt-${id}`}>Bendera<Req /></label>
                          <div className="rs-wrap">
                            <SearchableSelect
                              instanceId={`pt-${id}`}
                              inputId={`pt-${id}`}
                              isDisabled={off("perusahaanAdminItem")}
                              styles={SELECT_STYLES}
                              noOptionsMessage={() => "Bendera tidak ditemukan"}
                              value={company}
                              onChange={(v) => {
                                // Vendor milik perusahaan lama tidak berlaku lagi.
                                setField(id, { perusahaanAdminItem: v, vendorAdminItem: "" });
                                if (v) loadVendors(v);
                              }}
                              placeholder="Pilih bendera"
                              options={withCurrentOption(companies, company).map((c) => ({ value: c, label: c }))}
                            />
                          </div>
                        </div>
                        <div className="field">
                          <label htmlFor={`hga-${id}`}>Harga Tayang (Rp)<Req /></label>
                          <NumberInput id={`hga-${id}`} disabled={off("hargaTayangAdmin")} value={value(id, "hargaTayangAdmin", it.hargaTayangAdmin)} onChange={(v) => setField(id, { hargaTayangAdmin: v })} />
                        </div>
                        <div className="field">
                          <label htmlFor={`lia-${id}`}>Link Inaproc<Req /></label>
                          <input id={`lia-${id}`} type="url" disabled={off("linkInaprocAdmin")} value={String(value(id, "linkInaprocAdmin", it.linkInaprocAdmin))} onChange={(e) => setField(id, { linkInaprocAdmin: e.target.value })} />
                        </div>
                        <div className="field">
                          <label htmlFor={`ty-${id}`}>Sudah Tayang di Inaproc?<Req /></label>
                          <div className="rs-wrap">
                            <SearchableSelect
                              instanceId={`ty-${id}`}
                              inputId={`ty-${id}`}
                              isDisabled={off("tayangInaprocAdmin")}
                              isSearchable={false}
                              styles={SELECT_STYLES}
                              value={String(value(id, "tayangInaprocAdmin", it.tayangInaprocAdmin))}
                              onChange={(v) => setField(id, { tayangInaprocAdmin: v })}
                              placeholder="Belum dipilih"
                              options={["Ya", "Tidak"].map((o) => ({ value: o, label: o }))}
                            />
                          </div>
                        </div>
                        <div className="field">
                          <label>Foto Produk</label>
                          <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                            <ProductPhotoThumb full={(adminPhotos ?? photos).full[brand]} thumb={(adminPhotos ?? photos).thumb[brand]} alt={`foto produk ${it.merek ?? ""}`.trim()} />
                            {onPickAdminPhoto && (
                              <button type="button" className="secondary-button" disabled={locked || photoBusy !== "" || !brand} onClick={() => onPickAdminPhoto(brand, it.merek || "produk")}>
                                {photoBusy === `admin:${brand}` ? "Mengunggah…" : (adminPhotos ?? photos).full[brand] ? "Ganti Foto" : "Unggah Foto"}
                              </button>
                            )}
                          </div>
                        </div>
                        </div>
                      </section>
{!hideVendorPrice && (
                      <section className="item-section">
                        <h4 className="form-section">Harga Vendor</h4>
                        <div className="form-grid">
                        <div className="field">
                          <label htmlFor={`vd-${id}`}>Vendor / Supplier<Req /></label>
                          <div style={{ display: "flex", gap: 8 }}>
                            <div className="rs-wrap" style={{ flex: 1, minWidth: 0 }}>
                          <SearchableSelect
                            instanceId={`vd-${id}`}
                            inputId={`vd-${id}`}
                            isDisabled={off("vendorAdminItem") || !company}
                            isClearable
                            styles={SELECT_STYLES}
                            noOptionsMessage={() => "Vendor tidak ditemukan"}
                            value={vendor}
                            onChange={(v) => setField(id, { vendorAdminItem: v })}
                            placeholder={company ? "Cari vendor" : "Pilih perusahaan dahulu"}
                            options={withCurrentOption(vendors[company] ?? [], vendor).map((v) => ({ value: v, label: v }))}
                          />
                            </div>
                            {onAddVendor && (
                              <button
                                type="button"
                                className="secondary-button"
                                aria-label="Tambah vendor baru"
                                title="Tambah vendor baru"
                                disabled={off("vendorAdminItem")}
                                onClick={() => onAddVendor(id, company, it.kategori ?? "")}
                                style={{ height: 38, padding: "0 10px" }}
                              >
                                <Plus aria-hidden />
                              </button>
                            )}
                          </div>
                        </div>
                        <div className="field">
                          <label htmlFor={`lp-${id}`}>Link Pembelian</label>
                          <input id={`lp-${id}`} type="url" placeholder="https://" disabled={off("linkPembelian")} value={String(value(id, "linkPembelian", it.linkPembelian))} onChange={(e) => setField(id, { linkPembelian: e.target.value })} />
                        </div>
                        <div className="field-pair">
                        <div className="field">
                          <label htmlFor={`hp-${id}`}>Harga Penawaran (Per Item)<Req /></label>
                          <NumberInput id={`hp-${id}`} disabled={off("hargaPenawaran")} value={value(id, "hargaPenawaran", it.hargaPenawaran)} onChange={(v) => {
                            // Persentase pajak wajib, jadi nominalnya mengikuti harga baru.
                            setField(id, { hargaPenawaran: v });
                          }} />
                        </div>
                        <div className="field">
                          <label htmlFor={`ri-${id}`}>Realisasi (Qty)<Req /></label>
                          <NumberInput id={`ri-${id}`} disabled={off("realisasiPengajuan")} value={value(id, "realisasiPengajuan", it.realisasiPengajuan)} onChange={(v) => setField(id, { realisasiPengajuan: v })} />
                        </div>
                        </div>
                        <TaxFields
                          keyId={id}
                          harga={value(id, "hargaPenawaran", it.hargaPenawaran)}
                          sudah={String(value(id, "sudahTermasukPajak", it.sudahTermasukPajak))}
                          required
                          disabled={off("sudahTermasukPajak")}
                          onChange={(patch) => setField(id, patch)}
                        />
                        {it.kategori === "ELEKTRONIK_INSTALASI" && (
                          <InstallFields
                            keyId={id}
                            sudah={String(value(id, "sudahTermasukInstalasi", it.sudahTermasukInstalasi))}
                            biaya={value(id, "biayaInstalasi", it.biayaInstalasi)}
                            pajakSudah={String(value(id, "sudahTermasukPajakInstalasi", it.sudahTermasukPajakInstalasi))}
                            pajak={value(id, "pajakInstalasi", it.pajakInstalasi)}
                            required
                            disabled={off("sudahTermasukInstalasi")}
                            onChange={(patch) => setField(id, patch)}
                          />
                        )}
                        <MarginFields keyId={id} view={viewOf(withEdits(id, it))} item={{ ongkir: value(id, "ongkir", it.ongkir), marginPct: value(id, "marginPct", it.marginPct), feeDinasPct: value(id, "feeDinasPct", it.feeDinasPct), feeSalesPct: value(id, "feeSalesPct", it.feeSalesPct), feeLeaderSalesPct: value(id, "feeLeaderSalesPct", it.feeLeaderSalesPct) }} off={off} onChange={(patch) => setField(id, patch)}>
                          <div className="field">
                            <label>Total HPP</label>
                            <div className="readonly-value">{actual({ realisasiPengajuan: value(id, "realisasiPengajuan", it.realisasiPengajuan), hargaPenawaran: value(id, "hargaPenawaran", it.hargaPenawaran), sudahTermasukPajak: value(id, "sudahTermasukPajak", it.sudahTermasukPajak), sudahTermasukInstalasi: value(id, "sudahTermasukInstalasi", it.sudahTermasukInstalasi), biayaInstalasi: value(id, "biayaInstalasi", it.biayaInstalasi), sudahTermasukPajakInstalasi: value(id, "sudahTermasukPajakInstalasi", it.sudahTermasukPajakInstalasi), pajakInstalasi: value(id, "pajakInstalasi", it.pajakInstalasi) }, it.kategori === "ELEKTRONIK_INSTALASI")}</div>
                            {hint(viewOf(withEdits(id, it)).hppHint)}
                          </div>
                        </MarginFields>
                        <GroupTitle>Harga jual</GroupTitle>
                        <div className="form-grid four" style={{ gridColumn: "1 / -1" }}>
                          <div className="field">
                            <label htmlFor={`hj-${id}`}>Harga Jual Satuan</label>
                            <NumberInput id={`hj-${id}`} disabled={off("hargaJualSatuan")} value={viewOf(withEdits(id, it)).unit} onChange={(v) => setField(id, { hargaJualSatuan: v, marginPct: "" })} />
                            {hint(viewOf(withEdits(id, it)).unitHint)}
                          </div>
                          <OngkirField keyId={id} value={value(id, "ongkir", it.ongkir)} disabled={off("ongkir")} onChange={(v) => setField(id, { ongkir: v })} />
                          <div className="field">
                            <label>Total Harga Jual</label>
                            <div className="readonly-value">{sale(withEdits(id, it))}</div>
                            {hint(viewOf(withEdits(id, it)).saleHint)}
                          </div>
                          <div className="field">
                            <label>Nilai Terima</label>
                            <div className="readonly-value">{received(withEdits(id, it))}</div>
                            {hint(`Total harga jual ÷ 1,11 × 0,985`)}
                          </div>
                        </div>
                        </div>
                        {getAlts && setAlts && (
                          <AltVendorList
                            keyId={id}
                            alts={getAlts(id, it)}
                            onChange={(alts) => setAlts(id, alts)}
                            company={company}
                            vendors={vendors}
                            required={String(value(id, "statusBarangAdmin", it.statusBarangAdmin)).toLowerCase() === "done"}
                            vendorOff={off("vendorAdminItem")}
                            hargaOff={off("hargaPenawaran")}
                            qtyOff={off("realisasiPengajuan")}
                    taxOff={off("sudahTermasukPajak")}
                            off={off}
                            viewOf={(a) => viewOf({ ...a, kategori: it.kategori })}
                            sale={(a) => sale({ ...a, kategori: it.kategori })}
                            received={(a) => received({ ...a, kategori: it.kategori })}
                          />
                        )}
                      </section>
)}
                      {getProducts && setProducts && (() => {
                        const prods = getProducts(id, it);
                        const req = String(value(id, "statusBarangAdmin", it.statusBarangAdmin)).toLowerCase() === "done";
                        const R = req ? <Req /> : null;
                        const update = (k: number, patch: Partial<AltProduct>) => setProducts(id, prods.map((p, n) => (n === k ? { ...p, ...patch } : p)));
                        const dis = off("vendorAdminItem");
                        /** Simpan daftar ke server (bila ada handler), lalu tutup popup; gagal = popup tetap terbuka. */
                        const commit = async (next: AltProduct[]) => {
                          setProducts(id, next);
                          setProdError("");
                          if (onSaveProducts) {
                            setSavingProd(true);
                            const ok = await onSaveProducts(id, next);
                            setSavingProd(false);
                            if (!ok) return;
                          }
                          setProdModal(null);
                        };
                        const k = prodModal?.id === id ? prodModal.k : -1;
                        const p = prods[k];
                        const n = `${id}-p${k}`;
                        const pBrand = normalizeBrandKey(p?.merek ?? "");
                        const pCompany = company; // bendera produk alternatif selalu ikut barang utama
                        return (
                          <section className="item-section">
                            <h4 className="form-section">Produk Alternatif</h4>
                            {prods.length === 0 ? (
                              <p className="section-note">Opsional. Tambahkan produk pengganti bila produk utama tidak tersedia.</p>
                            ) : (
                              <div className="table-wrap">
                                <table className="stack">
                                  <thead><tr>{["No.", "Merek", "Qty", ...(hideVendorPrice ? [] : ["Harga Tayang", "Vendor", "Total HPP", "Total Harga Jual"])].map((h) => <th key={h}>{h}</th>)}</tr></thead>
                                  <tbody>
                                    {prods.map((x, i) => (
                                      <tr key={i} style={{ cursor: "pointer" }} onClick={() => setProdModal({ id, k: i })}>
                                        <td data-label="No.">{i + 1}</td>
                                        <td data-label="Merek" data-primary="">
                                          <button type="button" className="link-button" aria-label={`Buka produk alternatif ${i + 1}`} onClick={(e) => { e.stopPropagation(); setProdModal({ id, k: i }); }}>
                                            {x.merek || "(belum diisi)"}
                                          </button>
                                        </td>
                                        <td data-label="Qty">{x.qty || "-"}</td>
                                        {!hideVendorPrice && (
                                          <>
                                            <td data-label="Harga Tayang">{idr(x.hargaTayang)}</td>
                                            <td data-label="Vendor">{x.vendorAdminItem || "-"}</td>
                                            <td data-label="Total HPP">{actual(x, it.kategori === "ELEKTRONIK_INSTALASI")}</td>
                                            <td data-label="Total Harga Jual">{sale({ ...x, kategori: it.kategori })}</td>
                                          </>
                                        )}
                                      </tr>
                                    ))}
                                  </tbody>
                                </table>
                              </div>
                            )}
                            {prods.length < 5 && (
                              <button type="button" className="secondary-button item-alt-add" disabled={dis} onClick={() => { setProducts(id, [...prods, {}]); setProdModal({ id, k: prods.length }); }}>
                                <Plus className="size-4" aria-hidden /> Tambah Produk Alternatif
                              </button>
                            )}
                            {p && (
                              <Modal title={`Produk Alternatif ${k + 1}`} kicker={it.subKategori || "Barang"} wide onClose={() => { if (!savingProd) { setProdModal(null); setProdError(""); } }}>
                <section className="item-section">
                  <h4 className="form-section">Produk</h4>
                  <div className="form-grid">
                    <div className="field">
                      <label htmlFor={`pm-${n}`}>Merek Produk{R}</label>
                      <div className="rs-wrap">
                        <SearchableSelect
                          instanceId={`pm-${n}`}
                          inputId={`pm-${n}`}
                          isDisabled={dis}
                          styles={SELECT_STYLES}
                          noOptionsMessage={() => "Merek tidak ditemukan"}
                          value={p.merek ?? ""}
                          onChange={(v) => update(k, { merek: v })}
                          placeholder="Pilih atau ketik merek"
                          allowCreate
                          options={withCurrentOption(brands, p.merek).map((m) => ({ value: m, label: m }))}
                        />
                      </div>
                    </div>
                    <div className="field">
                      <label htmlFor={`pq-${n}`}>Qty{R}</label>
                      <NumberInput id={`pq-${n}`} disabled={dis} value={p.qty ?? ""} onChange={(v) => update(k, { qty: v })} />
                    </div>
                    {canEdit("paguPerItem") && (
                      <div className="field">
                        <label htmlFor={`pp-${n}`}>Pagu per Item (Rp){R}</label>
                        <NumberInput id={`pp-${n}`} disabled={locked} value={p.paguPerItem ?? ""} onChange={(v) => update(k, { paguPerItem: v })} />
                      </div>
                    )}
                    <div className="field wide">
                      <label htmlFor={`pd-${n}`}>Spesifikasi{R}</label>
                      <textarea id={`pd-${n}`} rows={3} disabled={dis} value={p.spesifikasi ?? ""} onChange={(e) => update(k, { spesifikasi: e.target.value })} />
                    </div>
                  </div>
                </section>
                <section className="item-section">
                  <h4 className="form-section">Harga Tayang (Inaproc)</h4>
                  <div className="form-grid five">
                    <div className="field">
                      <label htmlFor={`pt-${n}`}>Bendera</label>
                      <div className="rs-wrap">
                        <SearchableSelect
                          instanceId={`pt-${n}`}
                          inputId={`pt-${n}`}
                          isDisabled
                          styles={SELECT_STYLES}
                          value={pCompany}
                          placeholder="Pilih bendera di barang utama"
                          options={withCurrentOption(companies, pCompany).map((c) => ({ value: c, label: c }))}
                        />
                      </div>
                    </div>
                    <div className="field">
                      <label htmlFor={`ph-${n}`}>Harga Tayang (Rp){R}</label>
                      <NumberInput id={`ph-${n}`} disabled={dis} value={p.hargaTayang ?? ""} onChange={(v) => update(k, { hargaTayang: v })} />
                    </div>
                    <div className="field">
                      <label htmlFor={`pi-${n}`}>Link Inaproc{R}</label>
                      <input id={`pi-${n}`} type="url" disabled={dis} value={p.linkInaproc ?? ""} onChange={(e) => update(k, { linkInaproc: e.target.value })} />
                    </div>
                    <div className="field">
                      <label htmlFor={`py-${n}`}>Sudah Tayang di Inaproc?{R}</label>
                      <div className="rs-wrap">
                        <SearchableSelect
                          instanceId={`py-${n}`}
                          inputId={`py-${n}`}
                          isDisabled={off("tayangInaprocAdmin")}
                          isSearchable={false}
                          styles={SELECT_STYLES}
                          value={p.tayangInaprocAdmin ?? ""}
                          onChange={(v) => update(k, { tayangInaprocAdmin: v })}
                          placeholder="Belum dipilih"
                          options={["Ya", "Tidak"].map((o) => ({ value: o, label: o }))}
                        />
                      </div>
                    </div>
                    <div className="field">
                      <label>Foto Produk</label>
                      <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                        <ProductPhotoThumb full={photos.full[pBrand]} thumb={photos.thumb[pBrand]} alt={`foto produk ${p.merek ?? ""}`.trim()} />
                        {onPickPhoto && (
                          <button
                            type="button"
                            className="secondary-button"
                            aria-disabled={!p.merek || undefined}
                            disabled={locked || photoBusy !== ""}
                            onClick={() => (p.merek ? onPickPhoto(pBrand, p.merek) : setBrandHint(n))}
                          >
                            {photoBusy === pBrand ? "Mengunggah…" : photos.full[pBrand] ? "Ganti Foto" : "Unggah Foto"}
                          </button>
                        )}
                      </div>
                      {brandHint === n && !p.merek && <p role="alert" className="field-error">Merek harus dipilih terlebih dahulu</p>}
                    </div>
                  </div>
                </section>
{!hideVendorPrice && (
                <section className="item-section">
                  <h4 className="form-section">Harga Vendor</h4>
                  <div className="form-grid">
                    <div className="field">
                      <label htmlFor={`pv-${n}`}>Vendor / Supplier{R}</label>
                      <div className="rs-wrap">
                        <SearchableSelect
                          instanceId={`pv-${n}`}
                          inputId={`pv-${n}`}
                          isDisabled={off("vendorAdminItem") || !pCompany}
                          isClearable
                          styles={SELECT_STYLES}
                          noOptionsMessage={() => "Vendor tidak ditemukan"}
                          value={p.vendorAdminItem ?? ""}
                          onChange={(v) => update(k, { vendorAdminItem: v })}
                          placeholder={pCompany ? "Cari vendor" : "Pilih bendera dahulu"}
                          options={withCurrentOption(vendors[pCompany] ?? [], p.vendorAdminItem).map((v) => ({ value: v, label: v }))}
                        />
                      </div>
                    </div>
                    <div className="field">
                      <label htmlFor={`plp-${n}`}>Link Pembelian</label>
                      <input id={`plp-${n}`} type="url" placeholder="https://" disabled={off("linkPembelian")} value={p.linkPembelian ?? ""} onChange={(e) => update(k, { linkPembelian: e.target.value })} />
                    </div>
                    <div className="field-pair">
                    <div className="field">
                      <label htmlFor={`pw-${n}`}>Harga Penawaran (Per Item){R}</label>
                      <NumberInput id={`pw-${n}`} disabled={off("hargaPenawaran")} value={p.hargaPenawaran ?? ""} onChange={(v) => update(k, { hargaPenawaran: v })} />
                    </div>
                    <div className="field">
                      <label htmlFor={`pr-${n}`}>Realisasi (Qty){R}</label>
                      <NumberInput id={`pr-${n}`} disabled={off("realisasiPengajuan")} value={p.realisasiPengajuan ?? ""} onChange={(v) => update(k, { realisasiPengajuan: v })} />
                    </div>
                    </div>
                    <TaxFields keyId={n} harga={p.hargaPenawaran} sudah={p.sudahTermasukPajak ?? ""} required={req} disabled={off("sudahTermasukPajak")} onChange={(patch) => update(k, patch)} />
                    {it.kategori === "ELEKTRONIK_INSTALASI" && (
                      <InstallFields keyId={n} sudah={p.sudahTermasukInstalasi ?? ""} biaya={p.biayaInstalasi ?? ""} pajakSudah={p.sudahTermasukPajakInstalasi ?? ""} pajak={p.pajakInstalasi ?? ""} required={req} disabled={off("sudahTermasukInstalasi")} onChange={(patch) => update(k, patch)} />
                    )}
                    <MarginFields keyId={n} item={p} view={viewOf({ ...p, kategori: it.kategori })} off={off} onChange={(patch) => update(k, patch)}>
                      <div className="field">
                        <label>Total HPP</label>
                        <div className="readonly-value">{actual(p, it.kategori === "ELEKTRONIK_INSTALASI")}</div>
                        {hint(viewOf({ ...p, kategori: it.kategori }).hppHint)}
                      </div>
                    </MarginFields>
                    <GroupTitle>Harga jual</GroupTitle>
                    <div className="form-grid four" style={{ gridColumn: "1 / -1" }}>
                      <div className="field">
                        <label htmlFor={`hj-${n}`}>Harga Jual Satuan</label>
                        <NumberInput id={`hj-${n}`} disabled={off("hargaJualSatuan")} value={viewOf({ ...p, kategori: it.kategori }).unit} onChange={(v) => update(k, { hargaJualSatuan: v, marginPct: "" })} />
                        {hint(viewOf({ ...p, kategori: it.kategori }).unitHint)}
                      </div>
                      <OngkirField keyId={n} value={p.ongkir ?? ""} disabled={off("ongkir")} onChange={(v) => update(k, { ongkir: v })} />
                      <div className="field">
                        <label>Total Harga Jual</label>
                        <div className="readonly-value">{sale({ ...p, kategori: it.kategori })}</div>
                        {hint(viewOf({ ...p, kategori: it.kategori }).saleHint)}
                      </div>
                      <div className="field">
                        <label>Nilai Terima</label>
                        <div className="readonly-value">{received({ ...p, kategori: it.kategori })}</div>
                        {hint(`Total harga jual ÷ 1,11 × 0,985`)}
                      </div>
                    </div>
                  </div>
                  <AltVendorList
                    keyId={n}
                    alts={p.vendorAlternatif ?? []}
                    onChange={(alts) => update(k, { vendorAlternatif: alts })}
                    company={pCompany}
                    vendors={vendors}
                    required={req}
                    vendorOff={off("vendorAdminItem")}
                    hargaOff={off("hargaPenawaran")}
                    qtyOff={off("realisasiPengajuan")}
                    taxOff={off("sudahTermasukPajak")}
                    off={off}
                    viewOf={(a) => viewOf({ ...a, kategori: it.kategori })}
                    sale={(a) => sale({ ...a, kategori: it.kategori })}
                    received={(a) => received({ ...a, kategori: it.kategori })}
                  />
                </section>
)}
                <section className="item-section">
                  <h4 className="form-section">Catatan</h4>
                  <div className="form-grid">
                    <div className="field wide">
                      <label htmlFor={`pc-${n}`}>Catatan</label>
                      <textarea id={`pc-${n}`} rows={2} disabled={off("catatanAdminItem")} value={p.catatanAdminItem ?? ""} onChange={(e) => update(k, { catatanAdminItem: e.target.value })} />
                    </div>
                  </div>
                </section>
                <div className="form-actions" style={{ padding: "16px 0 0", border: 0 }}>
                  {prodError && <span role="alert" className="field-error" style={{ alignSelf: "center", margin: 0 }}>{prodError}</span>}
                  <button type="button" className="danger-button" disabled={dis || savingProd} onClick={() => void commit(prods.filter((_, m) => m !== k))}>Hapus Produk</button>
                  <button
                    type="button"
                    className="primary-button"
                    disabled={savingProd}
                    onClick={() => (p.merek ? void commit(prods) : setProdError("Merek harus dipilih terlebih dahulu"))}
                  >
                    {savingProd ? "Menyimpan…" : "Simpan"}
                  </button>
                </div>
                              </Modal>
                            )}
                          </section>
                        );
                      })()}
                      <section className="item-section">
                        <h4 className="form-section">Catatan</h4>
                        <div className="form-grid">
                        <div className="field wide">
                          <label htmlFor={`ct-${id}`}>Catatan</label>
                          <textarea id={`ct-${id}`} rows={2} disabled={off("catatanAdminItem")} value={String(value(id, "catatanAdminItem", it.catatanAdminItem))} onChange={(e) => setField(id, { catatanAdminItem: e.target.value })} />
                        </div>
                        </div>
                      </section>
                      {value(id, "statusApprovalItem", it.statusApprovalItem ?? "") === "Revisi" && (canEdit("feedbackLeader") || it.feedbackLeader) && (
                        <section className="item-section">
                          <h4 className="form-section">Feedback</h4>
                          <div className="form-grid">
                            <div className="field wide">
                              <label htmlFor={`fb-${id}`}>Feedback ke Admin Spesialis{value(id, "statusApprovalItem", it.statusApprovalItem) === "Revisi" && <Req />}</label>
                              <textarea
                                id={`fb-${id}`}
                                rows={3}
                                maxLength={2000}
                                placeholder={off("feedbackLeader") ? "Belum ada feedback" : "Masukan untuk Admin Specialist"}
                                disabled={off("feedbackLeader")}
                                value={String(value(id, "feedbackLeader", it.feedbackLeader))}
                                onChange={(e) => setField(id, { feedbackLeader: e.target.value })}
                              />
                            </div>
                          </div>
                        </section>
                      )}
                      {footer?.(it, id)}
                      </div>
                    </td>
                  </tr>
                )}
              </Fragment>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
