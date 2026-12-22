"use client";

import { ChevronDown, ChevronRight, Plus } from "lucide-react";
import { Fragment } from "react";
import type { StylesConfig } from "react-select";

import { ProductPhotoThumb } from "@/components/ui/product-photo-thumb";
import SearchableSelect from "@/components/ui/SearchableSelect";
import { ITEM_APPROVAL_STATUSES } from "@/lib/approval-edit";
import { normalizeBrandKey } from "@/lib/eproc-product-fields";
import { idr, withCurrentOption, type QmsRequestItem } from "@/lib/qms-tasks";
import { categoryLabel } from "@/lib/roles";

export type BrandPhotos = { full: Record<string, string>; thumb: Record<string, string> };

const ITEM_STATUSES = ["Todo", "Progress", "Hold", "Cancel", "Partial", "Done"];
const STATUS_CLASS: Record<string, string> = { Todo: "todo", Progress: "progress", Hold: "pending", Cancel: "cancelled", Partial: "partial", Done: "completed" };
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
    cursor: st.isDisabled ? "not-allowed" : "default",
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

const rupiah = (v: unknown) => (v === "" || v == null ? "" : Number(v).toLocaleString("id-ID"));
const product = (a: unknown, b: unknown) => (a === "" || a == null || b === "" || b == null ? "-" : idr(Number(a) * Number(b)));

/** Input angka dengan pemisah ribuan; nilai yang dikirim tetap angka. */
function NumberInput({ id, value, disabled, onChange }: { id: string; value: number | string; disabled: boolean; onChange: (v: number | "") => void }) {
  return (
    <input
      id={id}
      inputMode="numeric"
      disabled={disabled}
      value={rupiah(value)}
      onChange={(e) => {
        const digits = e.target.value.replace(/\D/g, "");
        onChange(digits === "" ? "" : Number(digits));
      }}
    />
  );
}

type Field = "spesifikasi" | "hargaTayang" | "perusahaanAdminItem" | "vendorAdminItem" | "realisasiPengajuan" | "hargaPenawaran" | "linkInaproc" | "linkEcom" | "tayangInaprocAdmin" | "catatanAdminItem" | "paguPerItem" | "statusBarangAdmin" | "statusApprovalItem";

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
  onAddVendor,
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
  setField: (id: string, patch: Partial<Record<Field, string | number>>) => void;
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
  /** Tanpa ini tombol + (vendor baru) tidak tampil. */
  onAddVendor?: (id: string, company: string, itemCategory: string) => void;
  footer?: (item: QmsRequestItem, id: string) => React.ReactNode;
}) {
  const cols = (showCategory ? 10 : 9) + (showApprovalStatus ? 1 : 0);
  const head = ["", "No.", ...(showCategory ? ["Kategori"] : []), "Sub Kategori", "Merek", "Qty", "Pagu per Item", "Total Harga Request", "Total Harga Aktual", "Status Barang", ...(showApprovalStatus ? ["Status Approval"] : [])];
  const off = (f: Field) => locked || !canEdit(f);
  return (
    <div className="table-wrap" tabIndex={0}>
      <table>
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
                <tr className={expanded ? "item-row-open" : undefined} style={{ cursor: "pointer" }} onClick={() => onToggle(id)}>
                  <td>
                    <button type="button" className="link-button" aria-expanded={expanded} aria-label={`${expanded ? "Tutup" : "Buka"} form barang ${i + 1}`} title="Detail barang" onClick={(e) => { e.stopPropagation(); onToggle(id); }}>
                      <Chevron className="size-4" aria-hidden="true" />
                    </button>
                  </td>
                  <td>{i + 1}</td>
                  {showCategory && <td>{it.kategori ? categoryLabel(it.kategori) : "-"}</td>}
                  <td>{it.subKategori || "-"}</td>
                  <td>{it.merek || "-"}</td>
                  <td>{it.qty ?? "-"}</td>
                  <td>{idr(it.paguPerItem)}</td>
                  <td>{product(value(id, "paguPerItem", it.paguPerItem), it.qty)}</td>
                  <td>{product(value(id, "realisasiPengajuan", it.realisasiPengajuan), value(id, "hargaPenawaran", it.hargaPenawaran))}</td>
                  <td onClick={(e) => e.stopPropagation()}>
                    <select
                      aria-label={`Status barang ${i + 1}`}
                      className={`item-status ${STATUS_CLASS[String(value(id, "statusBarangAdmin", it.statusBarangAdmin || "Todo"))] ?? ""}`}
                      disabled={locked || busy || !onStatus}
                      value={String(value(id, "statusBarangAdmin", it.statusBarangAdmin || "Todo"))}
                      onChange={(e) => onStatus?.(id, e.target.value)}
                    >
                      {ITEM_STATUSES.map((st) => <option key={st}>{st}</option>)}
                    </select>
                  </td>
                  {showApprovalStatus && (
                    <td onClick={(e) => e.stopPropagation()}>
                      <select
                        aria-label={`Status approval ${i + 1}`}
                        className={`item-status ${APPROVAL_CLASS[String(value(id, "statusApprovalItem", it.statusApprovalItem ?? ""))] ?? "pending"}`}
                        disabled={locked || busy || !onApprovalStatus}
                        value={String(value(id, "statusApprovalItem", it.statusApprovalItem ?? ""))}
                        onChange={(e) => onApprovalStatus?.(id, e.target.value)}
                      >
                        <option value="" disabled>Belum dinilai</option>
                        {ITEM_APPROVAL_STATUSES.map((st) => <option key={st}>{st}</option>)}
                      </select>
                    </td>
                  )}
                </tr>
                {expanded && (
                  <tr className="item-detail-open">
                    <td colSpan={cols} style={{ whiteSpace: "normal" }}>
                      <div className="form-grid">
                        <div className="field wide">
                          <label htmlFor={`sp-${id}`}>Spesifikasi</label>
                          <textarea id={`sp-${id}`} rows={4} disabled={off("spesifikasi")} value={String(value(id, "spesifikasi", it.spesifikasi))} onChange={(e) => setField(id, { spesifikasi: e.target.value })} />
                        </div>
                        {canEdit("paguPerItem") && (
                          <div className="field">
                            <label htmlFor={`pg-${id}`}>Pagu per Item (Rp)</label>
                            <NumberInput id={`pg-${id}`} disabled={locked} value={value(id, "paguPerItem", it.paguPerItem)} onChange={(v) => setField(id, { paguPerItem: v })} />
                          </div>
                        )}
                      </div>
                      <section className="item-section">
                        <h4 className="form-section">Harga Tayang (Inaproc)</h4>
                        <div className="form-grid">
                        <div className="field">
                          <label htmlFor={`pt-${id}`}>Perusahaan</label>
                          <select
                            id={`pt-${id}`}
                            disabled={off("perusahaanAdminItem")}
                            style={{ fontSize: 12 }}
                            value={company}
                            onChange={(e) => {
                              // Vendor milik perusahaan lama tidak berlaku lagi.
                              setField(id, { perusahaanAdminItem: e.target.value, vendorAdminItem: "" });
                              loadVendors(e.target.value);
                            }}
                          >
                            <option value="">Pilih perusahaan</option>
                            {withCurrentOption(companies, company).map((c) => <option key={c} value={c}>{c}</option>)}
                          </select>
                        </div>
                        <div className="field">
                          <label htmlFor={`hg-${id}`}>Harga Tayang (Rp)</label>
                          <NumberInput id={`hg-${id}`} disabled={off("hargaTayang")} value={value(id, "hargaTayang", it.hargaTayang)} onChange={(v) => setField(id, { hargaTayang: v })} />
                        </div>
                        <div className="field">
                          <label htmlFor={`li-${id}`}>Link Inaproc</label>
                          <input id={`li-${id}`} type="url" disabled={off("linkInaproc")} value={String(value(id, "linkInaproc", it.linkInaproc))} onChange={(e) => setField(id, { linkInaproc: e.target.value })} />
                        </div>
                        <div className="field">
                          <label htmlFor={`le-${id}`}>Link E-Commerce</label>
                          <input id={`le-${id}`} type="url" disabled={off("linkEcom")} value={String(value(id, "linkEcom", it.linkEcom))} onChange={(e) => setField(id, { linkEcom: e.target.value })} />
                        </div>
                        <div className="field">
                          <label htmlFor={`ty-${id}`}>Sudah Tayang di Inaproc?</label>
                          <select id={`ty-${id}`} disabled={off("tayangInaprocAdmin")} style={{ fontSize: 12 }} value={String(value(id, "tayangInaprocAdmin", it.tayangInaprocAdmin))} onChange={(e) => setField(id, { tayangInaprocAdmin: e.target.value })}>
                            <option value="">Belum dipilih</option>
                            {["Ya", "Tidak"].map((o) => <option key={o}>{o}</option>)}
                          </select>
                        </div>
                        <div className="field span2">
                          <label>Foto Produk</label>
                          <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                            <ProductPhotoThumb full={photos.full[brand]} thumb={photos.thumb[brand]} alt={`foto produk ${it.merek ?? ""}`.trim()} />
                            {onPickPhoto && (
                              <button type="button" className="secondary-button" disabled={locked || photoBusy !== "" || !brand} onClick={() => onPickPhoto(brand, it.merek || "produk")}>
                                {photoBusy === brand ? "Mengunggah…" : photos.full[brand] ? "Ganti Foto" : "Unggah Foto"}
                              </button>
                            )}
                          </div>
                        </div>
                        </div>
                      </section>
                      <section className="item-section">
                        <h4 className="form-section">Harga Vendor</h4>
                        <div className="form-grid">
                        <div className="field">
                          <label htmlFor={`vd-${id}`}>Vendor / Supplier</label>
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
                          <label htmlFor={`hp-${id}`}>Harga Penawaran (Per Item)</label>
                          <NumberInput id={`hp-${id}`} disabled={off("hargaPenawaran")} value={value(id, "hargaPenawaran", it.hargaPenawaran)} onChange={(v) => setField(id, { hargaPenawaran: v })} />
                        </div>
                        <div className="field">
                          <label htmlFor={`ri-${id}`}>Realisasi Pengajuan (Qty)</label>
                          <NumberInput id={`ri-${id}`} disabled={off("realisasiPengajuan")} value={value(id, "realisasiPengajuan", it.realisasiPengajuan)} onChange={(v) => setField(id, { realisasiPengajuan: v })} />
                        </div>
                        <div className="field">
                          <label>Total Harga Aktual</label>
                          <div className="readonly-value">{product(value(id, "realisasiPengajuan", it.realisasiPengajuan), value(id, "hargaPenawaran", it.hargaPenawaran))}</div>
                        </div>
                        </div>
                      </section>
                      <section className="item-section">
                        <h4 className="form-section">Catatan</h4>
                        <div className="form-grid">
                        <div className="field wide">
                          <label htmlFor={`ct-${id}`}>Catatan</label>
                          <textarea id={`ct-${id}`} rows={2} disabled={off("catatanAdminItem")} value={String(value(id, "catatanAdminItem", it.catatanAdminItem))} onChange={(e) => setField(id, { catatanAdminItem: e.target.value })} />
                        </div>
                        </div>
                      </section>
                      {footer?.(it, id)}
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
