"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";

import { useSession } from "@/components/session/SessionProvider";
import { ProposalPreview } from "@/components/sales-proposal/proposal-preview";
import { ProposalSummary } from "@/components/sales-proposal/proposal-summary";
import { Pencil } from "lucide-react";
import { DataTable } from "@/components/ui/data-table";
import { Modal } from "@/components/ui/modal";
import { isLeaderSalesPortal } from "@/lib/roles";
import { APPROVAL_ROLES, ITEM_APPROVAL_STATUSES, PROPOSAL_STATUS_BY_FINAL, QMS_FINAL_STATUSES, deriveFinalStatus } from "@/lib/approval-edit";
import { PPH_PCT, PPN_PCT, computeFeeMargin, recapByVendor, splitEvenly, type VendorRecap } from "@/lib/fee-margin";
import {
  categoryLabel,
  categoryProgress,
  groupBySubKategori,
  orderedCategories,
} from "@/lib/e-procurement-approval";
import { fmtDate, fmtDateTime } from "@/lib/format-date";
import { doneError, idr, withCurrentOption, type AltProduct, type AltVendor, type QmsRequestItem, taxDefaultsToPpn, TAX_ADD } from "@/lib/qms-tasks";
import { SALES_PROPOSAL_SOURCE, defaultTerms, proposalQuotationItems, type SalesProposal } from "@/lib/sales-proposal";
import { formatSegmen } from "@/lib/segmen";

import { useQms } from "../qms-context";
import { useSupplierOptions } from "@/hooks/use-supplier-options";
import { supplierKategoriFor } from "@/lib/supplier";
import { ProductDetailsTable } from "../product-details-table";
import { VendorModal } from "../vendor-modal";
import { useBrandPhotos } from "../use-brand-photos";
import { SphTab } from "./qms-sph-tab";
import { RequestStatusPill } from "../qms-portal-ui";
import { pctTone } from "../qms-ui";
import { LegacyEmbed } from "@/components/ui/legacy-embed";
import { EmptyRow, Panel } from "@/components/ui/panel";
import { ThousandsInput } from "@/components/ui/thousands-input";
import { Tabs } from "@/components/ui/tabs";

type Item = {
  id?: string;
  merek?: string;
  kategori?: string;
  subKategori?: string;
  spesifikasi?: string;
  qty?: number | string;
  paguPerItem?: number | string;
  hargaTayang?: number | string;
  hargaTayangAdmin?: number | string;
  merekAdmin?: string;
  marginPct?: number | string;
  feeDinasPct?: number | string;
  feeSalesPct?: number | string;
  feeLeaderSalesPct?: number | string;
  hargaJualSatuan?: number | string;
  hargaJualTermasukPpn?: boolean;
  sudahTermasukPajak?: string;
  hargaPenawaran?: number | string;
  linkInaproc?: string;
  linkEcom?: string;
  statusBarangAdmin?: string;
  statusApprovalItem?: string;
  tayangInaprocAdmin?: string;
  catatanAdminItem?: string;
  feedbackLeader?: string;
  perusahaanAdminItem?: string;
  vendorAdminItem?: string;
  realisasiPengajuan?: number | string;
  vendorAlternatif?: AltVendor[];
  produkAlternatif?: AltProduct[];
};

type Claim = { group: string; fullName: string; takenAt?: string | null; draftingStartedAt: string | null; statusAt?: string | null };

type Detail = {
  requestId: string;
  bendera?: string;
  requestor?: string;
  createdBy?: { role?: string };
  pemohon?: string;
  segmen?: string;
  lokasi?: string;
  tanggalSubmit?: string;
  deadlineUsulan?: string;
  statusUsulan?: string | null;
  statusAkhir?: string | null;
  categoryStatuses?: Record<string, string>;
  claims?: Claim[];
  items?: Item[];
  source?: string;
  usulanSales?: SalesProposal;
  brandPhotos?: Record<string, string>;
  brandThumbs?: Record<string, string>;
  termsSph?: string[];
};

/** Tanggal status kategori; klaim lama belum mencatatnya: Done memakai barang Done terakhir, Drafting memakai awal pengerjaan. */
function statusDateOf(claim: Claim | undefined, status: string | undefined, items: Item[]): string | null {
  if (claim?.statusAt) return claim.statusAt;
  if (String(status).toLowerCase() === "done") {
    const times = items.map((it) => (it as { tanggalDone?: string | null }).tanggalDone).filter((t): t is string => !!t).sort();
    return times.at(-1) ?? null;
  }
  return String(status).toLowerCase() === "drafting" ? (claim?.draftingStartedAt ?? null) : null;
}

const dash = (v: unknown) => (v === undefined || v === null || v === "" ? "-" : String(v));

type EditValue = string | number | boolean | AltVendor[] | AltProduct[];

const TEXT_FIELDS = ["spesifikasi", "perusahaanAdminItem", "vendorAdminItem", "linkInaproc", "linkEcom", "tayangInaprocAdmin", "statusBarangAdmin", "statusApprovalItem", "feedbackLeader", "spesifikasiAdmin", "merekAdmin", "linkInaprocAdmin", "linkEcomAdmin", "sudahTermasukPajak", "sudahTermasukInstalasi"];
const VENDOR_NUMBER_FIELDS = ["biayaInstalasi", "ongkir", "hargaJualSatuan", "marginPct", "feeDinasPct", "feeSalesPct", "feeLeaderSalesPct"];

const withoutKey = <T,>(o: Record<string, T>, k: string) => Object.fromEntries(Object.entries(o).filter(([key]) => key !== k));

/** Approval akhir: Leader bisa mengisi status akhir kapan saja, tanpa menunggu barang Done. */
function ApprovalTab({
  detail,
  onSaved,
  notify,
}: {
  detail: Detail;
  onSaved: (statusAkhir: string) => void;
  notify: (m: string) => void;
}) {
  const [value, setValue] = useState(detail.statusAkhir ?? "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const saved = detail.statusAkhir ?? "";

  async function save() {
    setSaving(true);
    setError("");
    try {
      const res = await fetch(`/api/e-procurement/requests/${encodeURIComponent(detail.requestId)}/approval`, {
        method: "PATCH",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ statusAkhir: value }),
      });
      const json = (await res.json().catch(() => ({}))) as { data?: { statusAkhir: string }; error?: string };
      if (!res.ok || !json.data) throw new Error(json.error ?? "Gagal menyimpan status akhir");
      onSaved(json.data.statusAkhir);
      notify("Status akhir disimpan");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Gagal menyimpan status akhir");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="panel-body">
      <h3 className="form-section">Status Request</h3>
      <div className="form-grid">
        <div className="field">
          <label>Status usulan (otomatis)</label>
          <div><RequestStatusPill status={detail.statusUsulan} /></div>
        </div>
        <div className="field">
          <label htmlFor="final-status">Status akhir</label>
          <select id="final-status" disabled={saving} value={value} onChange={(e) => setValue(e.target.value)}>
            <option value="">Belum dipilih</option>
            {withCurrentOption([...QMS_FINAL_STATUSES], saved).map((o) => <option key={o} value={o}>{o}</option>)}
          </select>
        </div>
      </div>
      {error && <div className="error-box" role="alert" style={{ marginTop: 16, marginBottom: 0 }}>{error}</div>}
      <div className="form-actions" style={{ padding: "20px 0 0", border: 0 }}>
        <button type="button" className="primary-button" disabled={saving || value === saved} onClick={() => void save()}>
          {saving ? "Menyimpan…" : "Simpan Status"}
        </button>
      </div>
    </div>
  );
}

const itemName = (it: Item) => it.merekAdmin || it.merek || it.subKategori || "-";

type PriceRow = { key?: string; name: string; vendor?: string; qty: number; price?: number | string };

/** Tabel barang, qty, harga satuan, dan subtotal; dipakai Harga Penayangan, Harga Vendor, dan Vendor Alternatif. */
function PriceTable({ rows, total, totalLabel, priceHead, withVendor = false }: { rows: PriceRow[]; total: number; totalLabel: string; priceHead: string; withVendor?: boolean }) {
  const head = ["Barang", ...(withVendor ? ["Vendor"] : []), "Qty", priceHead, "Subtotal"];
  return (
    <div className="table-wrap" tabIndex={0}>
      <table className="stack">
        <thead><tr>{head.map((h) => <th key={h}>{h}</th>)}</tr></thead>
        <tbody>
          {rows.length === 0 ? (
            <tr><td colSpan={head.length}>Belum ada barang.</td></tr>
          ) : rows.map((r, i) => (
            <tr key={r.key ?? i}>
              <td data-label="Barang" data-primary="">{r.name}</td>
              {withVendor && <td data-label="Vendor">{dash(r.vendor)}</td>}
              <td data-label="Qty">{r.qty || "-"}</td>
              <td data-label={priceHead}>{r.price ? idr(r.price) : "-"}</td>
              <td data-label="Subtotal">{r.price ? idr(Number(r.price) * r.qty) : "-"}</td>
            </tr>
          ))}
        </tbody>
        {rows.length > 0 && <tfoot><tr><th colSpan={head.length - 1} scope="row">{totalLabel}</th><th>{idr(total)}</th></tr></tfoot>}
      </table>
    </div>
  );
}

/** Ubah ongkir satu vendor: per barang, atau isi totalnya untuk dibagi rata. */
function OngkirModal({ vendor, onClose, onSave }: { vendor: VendorRecap; onClose: () => void; onSave: (items: { id: string; ongkir: number }[]) => Promise<void> }) {
  const [values, setValues] = useState<number[]>(() => vendor.products.map((p) => p.ongkir));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const sum = values.reduce((n, v) => n + v, 0);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      await onSave(vendor.products.map((p, i) => ({ id: p.id, ongkir: values[i] })));
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal menyimpan ongkir");
      setBusy(false);
    }
  }

  return (
    <Modal kicker="Ubah ongkir" title={vendor.vendor || "Vendor belum diisi"} onClose={onClose} busy={busy}>
      <form onSubmit={submit}>
        {vendor.products.map((p, i) => (
          <div className="field" key={p.id} style={{ marginBottom: 12 }}>
            <label htmlFor={`ok-${i}`}>{p.name} × {p.qty || "-"}</label>
            <ThousandsInput id={`ok-${i}`} disabled={busy} value={values[i]} onValueChange={(v) => setValues((all) => all.map((x, n) => (n === i ? Number(v) || 0 : x)))} />
          </div>
        ))}
        {vendor.products.length > 1 && (
          <div className="field section-divider" style={{ paddingTop: 12 }}>
            <label htmlFor="ok-total">Total ongkir vendor</label>
            <ThousandsInput id="ok-total" disabled={busy} value={sum} onValueChange={(v) => setValues(splitEvenly(Number(v) || 0, vendor.products.length))} />
            <small className="mut" style={{ display: "block", marginTop: 4 }}>Mengubah total membagi ongkir rata ke setiap barang.</small>
          </div>
        )}
        {error && <div className="error-box" role="alert" style={{ marginTop: 12, marginBottom: 0 }}>{error}</div>}
        <div className="form-actions" style={{ padding: "16px 0 0", border: 0 }}>
          <button type="button" className="secondary-button" disabled={busy} onClick={onClose}>Batal</button>
          <button type="submit" className="primary-button" disabled={busy}>{busy ? "Menyimpan…" : "Simpan"}</button>
        </div>
      </form>
    </Modal>
  );
}

/** Belanja per vendor; baris vendor dibuka untuk melihat rincian tiap produk yang dipesan. */
function VendorRecapSection({ items, onSaveOngkir }: { items: Item[]; onSaveOngkir?: (items: { id: string; ongkir: number }[]) => Promise<void> }) {
  const rows = recapByVendor(items);
  const [editing, setEditing] = useState<VendorRecap | null>(null);
  const total = (k: "hpp" | "ongkir") => idr(rows.reduce((n, r) => n + r[k], 0));
  return (
    <div className="panel-body section-divider">
      <h3 className="form-section">Rekap Vendor</h3>
      <DataTable
        rows={rows}
        rowKey={(r) => r.vendor}
        empty="Belum ada barang."
        noPager
        head={["Vendor", "Jumlah Produk", "Ongkir", "Total HPP"]}
        foot={["Total", rows.reduce((n, r) => n + r.products.length, 0), total("ongkir"), total("hpp")]}
        row={(r) => [
          <strong key="v">{r.vendor || "Vendor belum diisi"}</strong>,
          r.products.length,
          <span key="o" style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
            {idr(r.ongkir)}
            {onSaveOngkir && (
              <button type="button" className="icon-button" aria-label={`Ubah ongkir ${r.vendor || "vendor belum diisi"}`} title="Ubah ongkir" onClick={() => setEditing(r)}>
                <Pencil className="size-4" aria-hidden />
              </button>
            )}
          </span>,
          idr(r.hpp),
        ]}
        expand={(r) => (
          <table className="recap-table vendor-detail stack">
            <thead><tr>{["Produk", "Harga beli", "Ongkir", "Total HPP"].map((h) => <th key={h}>{h}</th>)}</tr></thead>
            <tbody>
              {r.products.map((p, i) => (
                <tr key={i}>
                  <td data-label="Produk" data-primary="">
                    <strong>{p.name}</strong>
                    {p.spesifikasi && <small>{p.spesifikasi}</small>}
                  </td>
                  <td data-label="Harga beli">
                    <span>{p.qty || "-"} × {p.harga ? idr(p.harga) : "-"}</span>
                    {p.pajak && <small>{p.pajak === "Sudah" ? "Sudah termasuk pajak" : p.pajak === TAX_ADD ? `Ditambah PPN ${PPN_PCT}%` : "Tanpa tambahan pajak"}</small>}
                  </td>
                  <td data-label="Ongkir">{idr(p.ongkir)}</td>
                  <td data-label="Total HPP"><strong>{idr(p.hpp)}</strong></td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      />
      {editing && onSaveOngkir && <OngkirModal vendor={editing} onClose={() => setEditing(null)} onSave={onSaveOngkir} />}
    </div>
  );
}

/** Garis tepi input di dalam tabel dibuat terlihat jelas. */
const INPUT_BORDER = { border: "1px solid #94a3b8", borderRadius: 6, background: "#fff" } as const;
const PCT_INPUT = { type: "number", inputMode: "decimal", min: 0, max: 100, step: "any" } as const;

type PctKey = "feeDinasPct" | "feeSalesPct" | "feeLeaderSalesPct" | "marginPct";
type Row = Record<PctKey, number | ""> & { hargaJualSatuan: number | ""; hargaJualTermasukPpn: boolean };
/** Urutan kolom sama dengan Product Details: fee dahulu, margin terakhir. */
const PCT_COLS: [PctKey, string][] = [["feeDinasPct", "Fee Dinas (%)"], ["feeSalesPct", "Fee Sales (%)"], ["feeLeaderSalesPct", "Fee Leader Sales (%)"], ["marginPct", "Margin (%)"]];
const pctOf = (v: unknown): number | "" => (v === "" || v == null || !Number.isFinite(Number(v)) ? "" : Number(v));
const isLive = (it: Item) => it.statusBarangAdmin?.toLowerCase() !== "cancel";
const BAR: [string, string][] = [["Pajak / potongan", "#8799b8"], ["Biaya proyek", "#d5deec"], ["Fee Dinas", "#9cc3f2"], ["Fee Sales", "#6aa6ec"], ["Fee Leader Sales", "#3f7fd0"], ["Laba", "#48d597"]];
const LABA = BAR.length - 1;
const LIGHT = "#566176";

/** Preview margin & fee; Leader mengatur margin, fee, harga jual, dan centang PPN tiap barang, hasilnya menggantikan isian Admin Spesialis. */
function MarginFeeTab({ detail, items, overview, readOnly, summaryOnly, hideVendor, onSaved, notify }: { detail: Detail; items: Item[]; overview: [string, React.ReactNode][]; readOnly: boolean; summaryOnly: boolean; hideVendor: boolean; onSaved: (rows: Record<string, number | string | boolean>[]) => void; notify: (m: string) => void }) {
  const saved = useMemo<Record<string, Row>>(() => Object.fromEntries(items.filter(isLive).map((it) => [it.id ?? "", {
    feeDinasPct: pctOf(it.feeDinasPct), feeSalesPct: pctOf(it.feeSalesPct), feeLeaderSalesPct: pctOf(it.feeLeaderSalesPct), marginPct: pctOf(it.marginPct),
    hargaJualSatuan: pctOf(it.hargaJualSatuan), hargaJualTermasukPpn: it.hargaJualTermasukPpn ?? taxDefaultsToPpn(it.sudahTermasukPajak),
  }])), [items]);
  const [rows, setRows] = useState<Record<string, Row>>(saved);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const dirty = JSON.stringify(rows) !== JSON.stringify(saved);
  const patchRow = (id: string, patch: Partial<Row>) => setRows((f) => ({ ...f, [id]: { ...f[id], ...patch } }));
  const preview = useMemo(() => items.map((it) => (rows[it.id ?? ""] ? { ...it, ...rows[it.id ?? ""] } : it)), [items, rows]);
  const calc = useMemo(() => computeFeeMargin(preview), [preview]);
  const live = items.filter(isLive);
  const nt = calc.nilaiTerima;
  const feeTotal = calc.feeDinas + calc.feeSales + calc.feeLeaderSales;
  const share = (rp: number) => (nt ? Math.round((rp / nt) * 10000) / 100 : 0);
  const feeRows: [string, number][] = [["Fee Dinas", calc.feeDinas], ["Fee Sales", calc.feeSales], ["Fee Leader Sales", calc.feeLeaderSales]];
  const sisa = nt - feeTotal;
  // Aliran total tagihan seperti kalkulator: pajak/potongan, biaya, fee, laba.
  const seg = [calc.gross - nt, calc.biaya, calc.feeDinas, calc.feeSales, calc.feeLeaderSales, Math.max(0, calc.margin)];
  // Deal bila semua barang dihitung dari margin yang diatur (tanpa harga jual satuan manual).
  const minDeal = useMemo(() => computeFeeMargin(preview.map((x) => ({ ...x, hargaJualSatuan: "" }))).hargaJual, [preview]);
  const incomplete = live.some((it) => !(computeFeeMargin([it]).hpp > 0));
  const status = incomplete
    ? { text: "Sementara, data belum lengkap", bg: "#f5c84f", fg: "#332400" }
    : calc.margin < 0 ? { text: "Rugi", bg: "#ff8d8d", fg: "#3b0508" }
    : calc.hargaJual < minDeal - 0.5 ? { text: "Di bawah target margin", bg: "#f5c84f", fg: "#332400" }
    : { text: "Margin sehat", bg: "#48d597", fg: "#06281a" };
  const segSum = seg.reduce((n, v) => n + Math.max(0, v), 0);

  async function save() {
    setSaving(true);
    setError("");
    try {
      const res = await fetch(`/api/e-procurement/requests/${encodeURIComponent(detail.requestId)}/approval`, {
        method: "PATCH",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ feeMargin: { items: Object.entries(rows).map(([id, r]) => ({ id, margin: r.marginPct, feeDinasPct: r.feeDinasPct, feeSalesPct: r.feeSalesPct, feeLeaderSalesPct: r.feeLeaderSalesPct, hargaJualSatuan: r.hargaJualSatuan, hargaJualTermasukPpn: r.hargaJualTermasukPpn })) } }),
      });
      const json = (await res.json().catch(() => ({}))) as { data?: { items: Record<string, number | string | boolean>[] }; error?: string };
      if (!res.ok || !json.data) throw new Error(json.error ?? "Gagal menyimpan margin & fee");
      onSaved(json.data.items);
      notify("Margin & fee disimpan");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Gagal menyimpan margin & fee");
    } finally {
      setSaving(false);
    }
  }

  async function saveOngkir(list: { id: string; ongkir: number }[]) {
    const res = await fetch(`/api/e-procurement/requests/${encodeURIComponent(detail.requestId)}/approval`, {
      method: "PATCH",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ongkir: list }),
    });
    const json = (await res.json().catch(() => ({}))) as { data?: { items: { id: string; ongkir: number }[] }; error?: string };
    if (!res.ok || !json.data) throw new Error(json.error ?? "Gagal menyimpan ongkir");
    onSaved(json.data.items);
    notify("Ongkir disimpan");
  }

  const off = saving || readOnly;
  return (
    <div className="sph-tab">
      <div className="panel-body">
        <h3 className="form-section">Overview Request</h3>
        <dl className="kv-grid">
          {overview.map(([k, v]) => <div className="kv" key={k}><dt>{k}</dt><dd>{v}</dd></div>)}
        </dl>
      </div>
      <div className="panel-body section-divider">
        <h3 className="form-section">Harga Penayangan</h3>
        <PriceTable rows={live.map((it) => ({ key: it.id, name: itemName(it), qty: Number(it.qty) || 0, price: it.hargaTayangAdmin }))} total={calc.hargaTayang} totalLabel="Total harga penayangan" priceHead="Harga Tayang" />
      </div>
      {!hideVendor && <VendorRecapSection items={preview} onSaveOngkir={readOnly ? undefined : saveOngkir} />}
      {!summaryOnly && (
        <div className="panel-body section-divider">
          <h3 className="form-section">Margin & Fee</h3>
          <p className="section-note">Atur margin, fee, dan harga jual tiap barang; angka awal dari Product Details (Admin Spesialis). Margin dan fee adalah persen dari nilai terima. Mengisi margin menghitung harga jual, mengisi harga jual satuan menghitung margin. Centang PPN bila harga jual sudah termasuk PPN.</p>
          <div className="table-wrap" tabIndex={0} style={{ marginTop: 16 }}>
            <table className="stack">
              <thead><tr><th>Barang</th><th>Qty</th><th>Sudah Termasuk Pajak?</th><th>Total HPP</th>{PCT_COLS.map(([, h]) => <th key={h}>{h}</th>)}<th>Harga Jual Satuan</th><th>Total Harga Jual</th></tr></thead>
              <tbody>
                {live.length === 0 ? <tr><td colSpan={PCT_COLS.length + 6}>Belum ada barang.</td></tr> : live.map((it) => {
                  const id = it.id ?? "";
                  const r = rows[id];
                  const prev = preview.filter((x) => x.id === it.id);
                  const one = computeFeeMargin(prev);
                  const qty = Number(it.realisasiPengajuan) || Number(it.qty) || 0;
                  const manual = Number(r?.hargaJualSatuan) > 0;
                  const unit: number | "" = manual ? Number(r?.hargaJualSatuan) : one.hargaJual && qty ? Math.round(one.hargaJual / qty) : "";
                  return (
                    <tr key={id}>
                      <td data-label="Barang" data-primary="">{itemName(it)}</td>
                      <td data-label="Qty">{qty || "-"}</td>
                      <td data-label="Sudah Termasuk Pajak?"><input type="checkbox" aria-label={`Harga jual sudah termasuk PPN ${itemName(it)}`} disabled={off} checked={r?.hargaJualTermasukPpn === true} onChange={(e) => patchRow(id, { hargaJualTermasukPpn: e.target.checked })} /></td>
                      <td data-label="Total HPP">{idr(one.hpp + one.ongkir)}</td>
                      {PCT_COLS.map(([k, h]) => (
                        <td data-label={h} key={k}>
                          <input aria-label={`${h} ${itemName(it)}`} {...PCT_INPUT} style={{ width: 88, ...INPUT_BORDER }} disabled={off}
                            value={k === "marginPct" && r?.marginPct === "" && manual ? one.marginPct : (r?.[k] ?? "")}
                            onChange={(e) => {
                              const v = e.target.value === "" ? "" : Number(e.target.value);
                              patchRow(id, k === "marginPct" ? { marginPct: v, ...(v !== "" && { hargaJualSatuan: "" }) } : { [k]: v });
                            }} />
                        </td>
                      ))}
                      <td data-label="Harga Jual Satuan">
                        <ThousandsInput aria-label={`Harga Jual Satuan ${itemName(it)}`} style={{ minWidth: 120, ...INPUT_BORDER }} disabled={off} value={unit} onValueChange={(v) => patchRow(id, { hargaJualSatuan: v, marginPct: "" })} />
                      </td>
                      <td data-label="Total Harga Jual">{one.invalid || !one.hargaJual ? "-" : idr(one.hargaJual)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {calc.invalid && <div className="error-box" role="alert" style={{ marginTop: 16, marginBottom: 0 }}>Margin + semua fee (dan PPh) harus kurang dari 100%. Barang yang melebihi tidak ikut dihitung.</div>}
        </div>
      )}
      <div className="panel-body section-divider">
        <h3 className="form-section">Total & Nilai Kontrak</h3>
        <dl className="kv-grid">
          <div className="kv"><dt>Total semua barang</dt><dd><strong>{idr(calc.hargaJual)}</strong></dd></div>
          <div className="kv"><dt>Nilai kontrak</dt><dd><strong>{idr(calc.hargaJual)}</strong></dd></div>
          <div className="kv"><dt>Nilai terima</dt><dd><strong>{idr(nt)}</strong></dd></div>
        </dl>
        <p className="section-note">Nilai kontrak = total harga jual semua barang. Nilai terima = DPP − PPh {PPH_PCT}%; DPP = harga jual ÷ {1 + PPN_PCT / 100} bila dicentang sudah termasuk PPN, selain itu = harga jual.</p>
      </div>
      <div className="panel-body section-divider">
        <h3 className="form-section">Pembagian Fee dari Nilai Terima</h3>
        <dl className="kv-grid">
          {feeRows.filter(([k]) => !summaryOnly || k !== "Fee Dinas").map(([k, v]) => <div className="kv" key={k}><dt>{k} ({share(v)}%)</dt><dd>{idr(v)}</dd></div>)}
          {!summaryOnly && (
            <>
              <div className="kv"><dt>Total fee ({share(feeTotal)}%)</dt><dd><strong>{idr(feeTotal)}</strong></dd></div>
              <div className="kv"><dt>Sisa nilai terima</dt><dd><strong style={{ color: sisa < 0 ? "var(--bad, #b91c1c)" : undefined }}>{idr(sisa)}</strong></dd></div>
            </>
          )}
        </dl>
        {!summaryOnly && <p className="section-note">Sisa nilai terima menutup biaya {idr(calc.biaya)} (HPP + ongkir) dan margin bersih {idr(calc.margin)}.</p>}
      </div>
      {!summaryOnly && (
        <div className="panel-body section-divider">
          <div style={{ color: "#14233d" }}>
            <div style={{ display: "flex", flexWrap: "wrap", gap: "20px 40px" }}>
              <div style={{ flex: "1 1 240px" }}>
                <span style={{ fontSize: 14, color: LIGHT }}>Laba bersih proyek</span>
                <b style={{ display: "block", fontSize: "clamp(24px,3.3vw,38px)", lineHeight: 1.1, fontWeight: 600, overflowWrap: "anywhere" }}>{idr(calc.margin)}</b>
                <span style={{ display: "inline-block", marginTop: 10, padding: "6px 12px", borderRadius: 6, fontSize: 14, fontWeight: 700, background: status.bg, color: status.fg }}>{status.text}</span>
              </div>
              <div style={{ flex: "2 1 360px", display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(max(200px,(100% - 56px) / 3),1fr))", gap: "12px 28px", alignContent: "start" }}>
                {([
                  ["Net project margin", `${share(calc.margin)}%`],
                  ["Nilai terima", idr(nt)],
                  ["Deal kontrak", idr(calc.hargaJual)],
                  ["Total fee dan insentif", idr(feeTotal)],
                  ["Harga deal minimum untuk target", idr(minDeal)],
                  ["Total biaya proyek", idr(calc.biaya)],
                ] as const).map(([k, v]) => (
                  <div key={k} style={{ borderTop: "1px solid #d9dde4", paddingTop: 8 }}>
                    <span style={{ fontSize: 14, color: LIGHT }}>{k}</span>
                    <b style={{ display: "block", fontSize: "clamp(17px,2.4vw,22px)", fontWeight: 600 }}>{v}</b>
                  </div>
                ))}
              </div>
            </div>
            <div style={{ marginTop: 22 }}>
              <p style={{ margin: "0 0 8px", fontSize: 14, color: LIGHT }}>Pembagian total tagihan {idr(calc.gross)}</p>
              <div role="img" aria-label={BAR.map(([n], i) => `${n} ${idr(seg[i])}`).join(", ")} style={{ display: "flex", height: 34, borderRadius: 4, overflow: "hidden", background: "#e2e8f0" }}>
                {seg.map((v, i) => <i key={BAR[i][0]} style={{ display: "block", width: `${segSum ? (Math.max(0, v) / segSum) * 100 : 0}%`, background: BAR[i][1] }} />)}
              </div>
              <div style={{ display: "flex", flexWrap: "wrap", gap: "4px 22px", marginTop: 8, fontSize: 14 }}>
                {BAR.map(([n, c], i) => (
                  <span key={n} style={{ display: "inline-flex", alignItems: "center", gap: 7 }}>
                    <span aria-hidden="true" style={{ width: 11, height: 11, borderRadius: 2, background: i === LABA && calc.margin < 0 ? "#ff8d8d" : c }} />
                    {i === LABA && calc.margin < 0 ? `Rugi ${idr(-calc.margin)}` : `${n} ${idr(seg[i])}`}
                  </span>
                ))}
              </div>
            </div>
          </div>
          {error && <div className="error-box" role="alert" style={{ marginTop: 16, marginBottom: 0 }}>{error}</div>}
          {!readOnly && (
            <div className="form-actions" style={{ padding: "20px 0 0", border: 0 }}>
              <button type="button" className="primary-button" disabled={saving || !dirty} onClick={() => void save()}>
                {saving ? "Menyimpan…" : "Simpan"}
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

/** `viewOnly`: hanya tab Overview, Product Details, dan Margin & Fee, tanpa perubahan data (Leader Sales). */
export function QmsApprovalDetail({ listHref, listLabel, viewOnly = false }: { listHref: string; listLabel: string; viewOnly?: boolean }) {
  const { requestId: raw } = useParams<{ requestId: string }>();
  const requestId = decodeURIComponent(raw ?? "");
  const { user, loading: sessionLoading } = useSession();
  const { notify } = useQms();
  const allowed = !!user && (viewOnly || APPROVAL_ROLES.includes(user.role));

  const [reloadKey, setReloadKey] = useState(0);
  const [result, setResult] = useState<{ key: string; detail: Detail | null; error: string } | null>(null);
  const [tab, setTab] = useState("Overview");
  const [showPdf, setShowPdf] = useState(false);
  const [openItem, setOpenItem] = useState<string | null>(null);
  const [vendorFor, setVendorFor] = useState<{ id: string; company: string; kategori: string } | null>(null);
  const [edits, setEdits] = useState<Record<string, Record<string, EditValue>>>({});
  const [savingId, setSavingId] = useState("");
  const [itemError, setItemError] = useState("");
  // Barang yang gagal disimpan karena Revisi tanpa feedback; pesannya hilang sendiri begitu status/feedback diperbaiki.
  const [revisiFor, setRevisiFor] = useState("");
  const { photos, adminPhotos, photoBusy, pick, pickAdmin, input: photoInput } = useBrandPhotos(`/api/e-procurement/requests/${encodeURIComponent(requestId)}`, tab === "Product Details", notify);
  const supplier = useSupplierOptions(tab === "Product Details");
  const { loadVendors } = supplier;
  const key = `${requestId}|${reloadKey}`;
  const loading = result?.key !== key;
  const detail = loading ? null : (result?.detail ?? null);

  useEffect(() => {
    if (!allowed) return;
    const controller = new AbortController();
    (async () => {
      let next: { key: string; detail: Detail | null; error: string };
      try {
        const res = await fetch(`/api/e-procurement/requests/${encodeURIComponent(requestId)}/detail`, { cache: "no-store", credentials: "include", signal: controller.signal });
        const json = (await res.json().catch(() => ({}))) as { data?: Detail; error?: string };
        if (!res.ok || !json.data) throw new Error(json.error || "Gagal memuat request");
        next = { key, detail: json.data, error: "" };
      } catch (e) {
        if (e instanceof DOMException && e.name === "AbortError") return;
        next = { key, detail: null, error: e instanceof Error ? e.message : "Gagal memuat request" };
      }
      if (!controller.signal.aborted) setResult(next);
    })();
    return () => controller.abort();
  }, [allowed, requestId, key]);

  const patch = useCallback((fn: (d: Detail) => Partial<Detail>) => {
    setResult((r) => (r?.detail ? { ...r, detail: { ...r.detail, ...fn(r.detail) } } : r));
  }, []);

  const items = useMemo(() => detail?.items ?? [], [detail]);
  // Vendor untuk perusahaan yang sudah tersimpan harus tersedia saat tab dibuka.
  useEffect(() => {
    if (tab !== "Product Details") return;
    for (const it of items) {
      if (it.perusahaanAdminItem) void loadVendors(it.perusahaanAdminItem);
    }
  }, [tab, items, loadVendors]);
  const groups = useMemo(() => groupBySubKategori(items), [items]);
  const categories = useMemo(() => {
    const statuses = detail?.categoryStatuses ?? {};
    const claims = detail?.claims ?? [];
    return orderedCategories(statuses).map((group) => {
      const its = items.filter((it) => it.kategori === group);
      return {
        group,
        status: statuses[group],
        count: its.length,
        qty: its.reduce((s, it) => s + (Number(it.qty) || 0), 0),
        claim: claims.find((c) => c.group === group) ?? null,
        statusAt: statusDateOf(claims.find((c) => c.group === group), status, its),
      };
    });
  }, [detail, items]);

  if (sessionLoading || (allowed && loading)) return <div className="loading">Memuat data…</div>;
  if (!allowed) {
    return (
      <Panel title="Tidak punya akses">
        <EmptyRow text="Halaman approval hanya untuk Superadmin, Admin, dan Leader." />
      </Panel>
    );
  }
  if (!detail) {
    return (
      <div className="error-box" role="alert">
        {result?.error || "Request tidak ditemukan"}{" "}
        <button type="button" className="link-button" onClick={() => setReloadKey((k) => k + 1)}>Coba lagi</button>
      </div>
    );
  }

  const proposalOnly = detail.source === SALES_PROPOSAL_SOURCE;
  const tabs = viewOnly
    ? proposalOnly ? ["Overview", "SPH Mandiri", "Margin & Fee"] : ["Overview", "Product Details", "Margin & Fee"]
    : proposalOnly
    ? ["Overview", "SPH Mandiri", "Approval", "Margin & Fee", "Generate SPH"]
    : ["Overview", "Product Details", "Margin & Fee", "Generate SPH"];
  // SPH Mandiri murni: barang dan T&C surat penawaran berasal dari usulannya.
  const sphTerms = (proposalOnly ? detail.usulanSales?.terms : detail.termsSph) ?? defaultTerms();
  const sphRequest = proposalOnly && detail.usulanSales
    ? { ...detail, items: proposalQuotationItems(detail.usulanSales), termsSph: sphTerms }
    : detail;
  const progress = categoryProgress(detail.categoryStatuses ?? {});
  const onItemSaved = (saved: Item, statusAkhir?: string) =>
    patch((d) => ({ items: d.items?.map((x) => (x.id === saved.id ? { ...x, ...saved } : x)), ...(statusAkhir !== undefined && { statusAkhir }) }));

  // Status akhir otomatis dari status approval barang, termasuk perubahan yang belum disimpan.
  const mergedItems = items.map((it) => ({ ...it, ...edits[it.id ?? ""] }));
  const finalPreview = deriveFinalStatus(mergedItems);
  const savedFinal = detail.statusAkhir ?? "";
  const revisiItem = revisiFor ? mergedItems.find((x) => x.id === revisiFor) : undefined;
  const revisiFixed = !!revisiFor && !(revisiItem?.statusApprovalItem === "Revisi" && !String(revisiItem.feedbackLeader ?? "").trim());
  const shownError = revisiFixed ? "" : itemError;

  /** Simpan koreksi satu barang (harga, qty, catatan, isian teks, status) lewat endpoint approval. */
  const saveItem = async (it: Item, id: string, extra: Record<string, string | number> = {}): Promise<boolean> => {
    const e = { ...edits[id], ...extra };
    const merged = { ...it, ...e } as Partial<QmsRequestItem>;
    if (merged.statusApprovalItem === "Revisi" && !String(merged.feedbackLeader ?? "").trim()) {
      setOpenItem(id);
      setRevisiFor(id);
      setItemError(`Feedback wajib diisi untuk barang ${it.merek || it.subKategori || ""} karena status approval Revisi`.replace("  ", " "));
      return false;
    }
    const doneIssue = String(merged.statusBarangAdmin).toLowerCase() === "done" ? doneError(merged) : null;
    if (doneIssue) {
      setRevisiFor("");
      setItemError(doneIssue);
      return false;
    }
    const num = (f: keyof Item) => {
      const v = e[f] ?? it[f];
      return v === "" || v == null ? "" : Number(v);
    };
    setSavingId(id);
    setItemError("");
    setRevisiFor("");
    try {
      const res = await fetch(`/api/e-procurement/requests/${encodeURIComponent(detail.requestId)}/approval`, {
        method: "PATCH",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          item: {
            id: it.id,
            paguPerItem: num("paguPerItem"),
            hargaTayang: num("hargaTayang"),
            realisasiPengajuan: num("realisasiPengajuan"),
            hargaPenawaran: num("hargaPenawaran"),
            hargaTayangAdmin: num("hargaTayangAdmin"),
            catatanAdminItem: String(e.catatanAdminItem ?? it.catatanAdminItem ?? ""),
            ...Object.fromEntries(TEXT_FIELDS.filter((f) => e[f] !== undefined).map((f) => [f, String(e[f])])),
            ...Object.fromEntries(VENDOR_NUMBER_FIELDS.filter((f) => e[f] !== undefined).map((f) => [f, e[f]])),
            ...(e.vendorAlternatif !== undefined && { vendorAlternatif: e.vendorAlternatif }),
            ...(e.produkAlternatif !== undefined && { produkAlternatif: e.produkAlternatif }),
          },
        }),
      });
      const json = (await res.json().catch(() => ({}))) as { data?: { item: Item; statusAkhir?: string }; error?: string };
      if (!res.ok || !json.data) throw new Error(json.error ?? "Gagal menyimpan perubahan");
      onItemSaved(json.data.item, json.data.statusAkhir);
      setEdits((e) => withoutKey(e, id));
      notify("Perubahan barang disimpan");
      return true;
    } catch (err) {
      setItemError(err instanceof Error ? err.message : "Gagal menyimpan perubahan");
      return false;
    } finally {
      setSavingId("");
    }
  };

  /** Simpan semua barang yang punya perubahan; berhenti di barang pertama yang gagal. */
  const saveAll = async () => {
    for (const id of Object.keys(edits)) {
      const it = items.find((x) => (x.id ?? "") === id);
      if (it && !(await saveItem(it, id))) return;
    }
  };

  /** Simpan produk alternatif satu barang saja (isian barang lain yang belum disimpan tidak ikut). */
  const saveProducts = async (id: string, products: AltProduct[]) => {
    const it = items.find((x) => (x.id ?? "") === id);
    if (!it) return false;
    const num = (v: unknown) => (v === "" || v == null ? "" : Number(v));
    try {
      const res = await fetch(`/api/e-procurement/requests/${encodeURIComponent(detail.requestId)}/approval`, {
        method: "PATCH",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          item: {
            id,
            paguPerItem: num(it.paguPerItem),
            hargaTayang: num(it.hargaTayang),
            realisasiPengajuan: num(it.realisasiPengajuan),
            hargaPenawaran: num(it.hargaPenawaran),
            catatanAdminItem: it.catatanAdminItem ?? "",
            produkAlternatif: products,
          },
        }),
      });
      const json = (await res.json().catch(() => ({}))) as { data?: { item: Item }; error?: string };
      if (!res.ok || !json.data) throw new Error(json.error ?? "Gagal menyimpan produk alternatif");
      onItemSaved(json.data.item);
      setEdits((e) => {
        const { produkAlternatif: _saved, ...rest } = e[id] ?? {};
        void _saved;
        const next = { ...e };
        if (Object.keys(rest).length) next[id] = rest;
        else delete next[id];
        return next;
      });
      notify("Produk alternatif tersimpan");
      return true;
    } catch (err) {
      notify(err instanceof Error ? err.message : "Gagal menyimpan produk alternatif", "error");
      return false;
    }
  };

  const overview: [string, React.ReactNode][] = [
    ["Request Number", detail.requestId],
    ["Tanggal Masuk", fmtDateTime(detail.tanggalSubmit)],
    ["Deadline Usulan", fmtDate(detail.deadlineUsulan)],
    ["Requestor", dash(detail.requestor)],
    ["Pemohon", dash(detail.pemohon)],
    ["Segmen", formatSegmen(detail.segmen)],
    ["Lokasi", dash(detail.lokasi)],
    ["Tipe", proposalOnly ? "SPH Mandiri" : "Form Quotation"],
  ];

  return (
    <Panel
      title={detail.requestId}
      actions={
        viewOnly && proposalOnly
          ? <button type="button" className="secondary-button" onClick={() => setShowPdf(true)}>Preview PDF</button>
          : <RequestStatusPill status={detail.statusUsulan} />
      }
    >
      <Tabs tabs={tabs} value={tab} onChange={setTab} />
      {showPdf && detail.usulanSales && (
        <LegacyEmbed>
          <ProposalPreview requestId={detail.requestId} proposal={detail.usulanSales} onClose={() => setShowPdf(false)} />
        </LegacyEmbed>
      )}
      {photoInput}
      {vendorFor && (
        <VendorModal
          companies={supplier.companies}
          company={vendorFor.company}
          kategori={vendorFor.kategori}
          onClose={() => setVendorFor(null)}
          onSaved={async ({ perusahaan, name }) => {
            await supplier.reloadVendors(perusahaan);
            setEdits((e) => ({ ...e, [vendorFor.id]: { ...e[vendorFor.id], perusahaanAdminItem: perusahaan, vendorAdminItem: name } }));
            setVendorFor(null);
            notify(`Vendor ${name} ditambahkan`);
          }}
        />
      )}

      {tab === "Overview" && (
        <>
          <div className="panel-body">
            <h3 className="form-section">Request Information</h3>
            <dl className="kv-grid">
              {overview.map(([k, v]) => <div className="kv" key={k}><dt>{k}</dt><dd>{v}</dd></div>)}
            </dl>
          </div>
          {!proposalOnly && (
            <div className="panel-body section-divider">
              <h3 className="form-section">Progres Kategori</h3>
              <p className="section-note">{progress.closed} dari {progress.total} kategori selesai (Done atau Cancel) · {progress.percent}%</p>
              <div className="bar" aria-label={`${progress.percent} persen selesai`}><span style={{ width: `${progress.percent}%`, background: pctTone(progress.percent) }} /></div>
              <div className="table-wrap" tabIndex={0} style={{ marginTop: 16 }}>
                <table className="stack">
                  <thead><tr>{["Kategori", "Barang", "Total Qty", "Dikerjakan Oleh", "Mulai Dikerjakan", "Status", "Tanggal Status"].map((h) => <th key={h}>{h}</th>)}</tr></thead>
                  <tbody>
                    {categories.length === 0 ? (
                      <tr><td colSpan={7}>Belum ada kategori.</td></tr>
                    ) : categories.map((c) => (
                      <tr key={c.group}>
                        <td data-label="Kategori" data-primary="">{categoryLabel(c.group)}</td>
                        <td data-label="Barang">{c.count}</td>
                        <td data-label="Total Qty">{c.qty}</td>
                        <td data-label="Dikerjakan Oleh">{c.claim ? c.claim.fullName : "Belum dikerjakan"}</td>
                        <td data-label="Mulai Dikerjakan">{c.claim ? fmtDateTime(c.claim.draftingStartedAt ?? c.claim.takenAt) : "-"}</td>
                        <td data-label="Status"><RequestStatusPill status={c.status} /></td>
                        <td data-label="Tanggal Status">{c.statusAt ? fmtDateTime(c.statusAt) : "-"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </>
      )}

      {tab === "SPH Mandiri" && detail.usulanSales && (
        <div className="panel-body">
          <LegacyEmbed>
            <ProposalSummary
              title="SPH Mandiri"
              requestId={detail.requestId}
              proposal={detail.usulanSales}
              hidePreview={viewOnly}
              onSaved={viewOnly ? undefined : (usulanSales) => {
                patch(() => ({ usulanSales }));
                notify("Penawaran disimpan");
              }}
            />
          </LegacyEmbed>
        </div>
      )}

      {tab === "Product Details" && !viewOnly && !proposalOnly && (
        <div className="panel-body bulk-bar" style={{ display: "flex", flexWrap: "wrap", gap: 16, alignItems: "flex-end" }}>
          <div className="field" style={{ minWidth: 240 }}>
            <label htmlFor="bulk-approval">Ubah semua status approval</label>
            <select
              id="bulk-approval"
              value=""
              disabled={savingId !== ""}
              onChange={(e) => {
                const st = e.target.value;
                if (!st) return;
                setEdits((prev) => {
                  const next = { ...prev };
                  for (const it of items) {
                    if (it.id && String(it.statusBarangAdmin ?? "").toLowerCase() !== "cancel") next[it.id] = { ...next[it.id], statusApprovalItem: st };
                  }
                  return next;
                });
              }}
            >
              <option value="">Pilih status…</option>
              {ITEM_APPROVAL_STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
            </select>
          </div>
          <div style={{ minWidth: 200 }}>
            <p className="figure-label" style={{ margin: 0 }}>Status Akhir (otomatis)</p>
            <strong style={{ fontSize: 16 }}>{finalPreview || "Belum ditentukan"}</strong>
            {finalPreview !== savedFinal && <span className="section-note"> · tersimpan: {savedFinal || "-"}</span>}
          </div>
          {Object.keys(edits).length > 0 && (
            <div className="bulk-save" style={{ display: "flex", alignItems: "center", gap: 12, marginLeft: "auto" }}>
              {shownError && savingId === "" && <span role="alert" style={{ color: "var(--red)", fontSize: 12 }}>{shownError}</span>}
              <button type="button" className="primary-button" disabled={savingId !== ""} onClick={() => void saveAll()}>
                {savingId !== "" ? "Menyimpan…" : `Simpan ${Object.keys(edits).length} perubahan`}
              </button>
            </div>
          )}
        </div>
      )}

      {tab === "Product Details" && viewOnly && !proposalOnly && (
        <div className="panel-body">
          <p className="figure-label" style={{ margin: 0 }}>Status Akhir</p>
          <strong style={{ fontSize: 16 }}>{savedFinal || "Belum ditentukan"}</strong>
        </div>
      )}

      {tab === "Product Details" && (
        <ProductDetailsTable
          items={groups.flatMap((g) => g.items) as QmsRequestItem[]}
          salesBendera={detail.bendera}
          showCategory
          openItem={openItem}
          onToggle={(id) => setOpenItem(openItem === id ? null : id)}
          locked={viewOnly}
          busy={savingId !== ""}
          value={(id, field, fallback) => (edits[id]?.[field] ?? (fallback as string | number | undefined) ?? "") as string | number}
          getAlts={(id, it) => (edits[id]?.vendorAlternatif as AltVendor[] | undefined) ?? it.vendorAlternatif ?? []}
          setAlts={(id, alts) => setEdits((e) => ({ ...e, [id]: { ...e[id], vendorAlternatif: alts } }))}
          getProducts={(id, it) => (edits[id]?.produkAlternatif as AltProduct[] | undefined) ?? it.produkAlternatif ?? []}
          setProducts={(id, products) => setEdits((e) => ({ ...e, [id]: { ...e[id], produkAlternatif: products } }))}
          onSaveProducts={saveProducts}
          hideVendorPrice={isLeaderSalesPortal(user?.role)}
          setField={(id, patch) => setEdits((e) => ({ ...e, [id]: { ...e[id], ...patch } }))}
          canEdit={(f) => !viewOnly && f !== "paguPerItem" && (f !== "feedbackLeader" || user?.role === "LEADER_SPECIALIST") && (user?.role === "LEADER_SPECIALIST" || user?.role === "SUPERADMIN" || !["sudahTermasukPajak", "sudahTermasukInstalasi", ...VENDOR_NUMBER_FIELDS].includes(f))}
          showApprovalStatus
          onApprovalStatus={viewOnly ? undefined : (id, st) => {
            // Disimpan lewat tombol Simpan di form barang, seperti Status Barang.
            setEdits((e) => {
              const now = String(e[id]?.statusBarangAdmin ?? items.find((x) => x.id === id)?.statusBarangAdmin ?? "");
              // Keluar dari Revisi: status barang yang ikut Revisi dikembalikan ke Done.
              const barang = st === "Revisi" ? "Revisi" : now === "Revisi" ? "Done" : undefined;
              return { ...e, [id]: { ...e[id], statusApprovalItem: st, ...(barang && { statusBarangAdmin: barang }) } };
            });
            setOpenItem(id);
          }}
          onStatus={(id, st) => {
            const it = items.find((x) => (x.id ?? "") === id);
            const err = st === "Done" && it ? doneError({ ...it, ...edits[id] } as Partial<QmsRequestItem>) : null;
            if (err) {
              setOpenItem(id);
              return notify(err, "error");
            }
            // Disimpan lewat tombol Simpan di form barang, jadi form dibuka agar tombolnya terlihat.
            setEdits((e) => ({ ...e, [id]: { ...e[id], statusBarangAdmin: st } }));
            setOpenItem(id);
          }}
          companies={supplier.companies}
          vendors={supplier.vendors}
          loadVendors={(c) => void supplier.loadVendors(c)}
          photos={photos}
          photoBusy={photoBusy}
          onPickPhoto={pick}
          adminPhotos={adminPhotos}
          onPickAdminPhoto={pickAdmin}
          onAddVendor={viewOnly ? undefined : (id, company, itemCategory) => setVendorFor({ id, company, kategori: supplierKategoriFor(itemCategory) })}
          footer={(it, id) =>
            !viewOnly && edits[id] ? (
              <div className="form-actions" style={{ padding: "16px 0 0", border: 0 }}>
                {shownError && savingId === "" && <span role="alert" style={{ alignSelf: "center", color: "var(--red)", fontSize: 12 }}>{shownError}</span>}
                <button type="button" className="secondary-button" disabled={savingId !== ""} onClick={() => setEdits((e) => withoutKey(e, id))}>Batal</button>
                <button type="button" className="primary-button" disabled={savingId !== ""} onClick={() => void saveItem(it, id)}>{savingId === id ? "Menyimpan…" : "Simpan"}</button>
              </div>
            ) : null
          }
        />
      )}

      {tab === "Approval" && proposalOnly && (
        <ApprovalTab detail={detail} onSaved={(statusAkhir) =>
            patch(() => ({ statusAkhir, ...(proposalOnly ? { statusUsulan: PROPOSAL_STATUS_BY_FINAL[statusAkhir] ?? null } : {}) }))
          } notify={notify} />
      )}

      {tab === "Margin & Fee" && (
        <MarginFeeTab detail={detail} items={items} overview={overview} readOnly={viewOnly} summaryOnly={user?.role === "LEADER_SALES"} hideVendor={isLeaderSalesPortal(user?.role)} onSaved={(rows) => patch((d) => ({ items: d.items?.map((x) => ({ ...x, ...rows.find((r) => r.id === x.id) })) }))} notify={notify} />
      )}

      {tab === "Generate SPH" && (
        <SphTab
          request={sphRequest}
          notify={notify}
          onAltShown={(id, index, show) =>
            patch((d) => ({
              items: d.items?.map((x) =>
                x.id === id ? { ...x, produkAlternatif: x.produkAlternatif?.map((a, n) => (n === index ? { ...a, tampilkanSph: show } : a)) } : x,
              ),
            }))
          }
          onTermsSaved={(terms) =>
            patch((d) => (proposalOnly && d.usulanSales ? { usulanSales: { ...d.usulanSales, terms } } : { termsSph: terms }))
          }
        />
      )}

      <div className="form-actions">
        <Link className="secondary-button" href={listHref}>Kembali ke {listLabel}</Link>
      </div>
    </Panel>
  );
}
