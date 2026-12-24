"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";

import { useSession } from "@/components/session/SessionProvider";
import { ProposalPreview } from "@/components/sales-proposal/proposal-preview";
import { ProposalSummary } from "@/components/sales-proposal/proposal-summary";
import { isLeaderSalesPortal } from "@/lib/roles";
import { APPROVAL_ROLES, ITEM_APPROVAL_STATUSES, PROPOSAL_STATUS_BY_FINAL, QMS_FINAL_STATUSES, deriveFinalStatus, type FeeMargin } from "@/lib/approval-edit";
import {
  categoryLabel,
  categoryProgress,
  groupBySubKategori,
  orderedCategories,
} from "@/lib/e-procurement-approval";
import { fmtDate, fmtDateTime } from "@/lib/format-date";
import { doneError, withCurrentOption, type AltProduct, type AltVendor, type QmsRequestItem } from "@/lib/qms-tasks";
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
import { Tabs } from "@/components/ui/tabs";
import { ThousandsInput } from "@/components/ui/thousands-input";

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
  feeMargin?: FeeMargin;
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

type EditValue = string | number | AltVendor[] | AltProduct[];

const TEXT_FIELDS = ["spesifikasi", "perusahaanAdminItem", "vendorAdminItem", "linkInaproc", "linkEcom", "tayangInaprocAdmin", "statusBarangAdmin", "statusApprovalItem", "feedbackLeader", "spesifikasiAdmin", "merekAdmin", "linkInaprocAdmin", "linkEcomAdmin"];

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

/** Margin (persen, boleh desimal), Fee Dinas, dan Fee Sales per request. */
function MarginFeeTab({ detail, readOnly, onSaved, notify }: { detail: Detail; readOnly: boolean; onSaved: (v: FeeMargin) => void; notify: (m: string) => void }) {
  const saved = detail.feeMargin;
  const [form, setForm] = useState<FeeMargin>({ margin: saved?.margin ?? "", feeDinas: saved?.feeDinas ?? "", feeSales: saved?.feeSales ?? "" });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const dirty = form.margin !== (saved?.margin ?? "") || form.feeDinas !== (saved?.feeDinas ?? "") || form.feeSales !== (saved?.feeSales ?? "");
  const setFee = (k: "feeDinas" | "feeSales") => (v: number | "") => setForm((f) => ({ ...f, [k]: v }));

  async function save() {
    setSaving(true);
    setError("");
    try {
      const res = await fetch(`/api/e-procurement/requests/${encodeURIComponent(detail.requestId)}/approval`, {
        method: "PATCH",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ feeMargin: form }),
      });
      const json = (await res.json().catch(() => ({}))) as { data?: { feeMargin: FeeMargin }; error?: string };
      if (!res.ok || !json.data) throw new Error(json.error ?? "Gagal menyimpan margin & fee");
      onSaved(json.data.feeMargin);
      notify("Margin & fee disimpan");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Gagal menyimpan margin & fee");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="panel-body">
      <h3 className="form-section">Margin & Fee</h3>
      <div className="form-grid">
        <div className="field">
          <label htmlFor="mf-margin">Margin (%)</label>
          <input id="mf-margin" type={readOnly ? "text" : "number"} inputMode="decimal" min={0} max={100} step="any" disabled={saving || readOnly} value={form.margin} onChange={(e) => setForm((f) => ({ ...f, margin: e.target.value === "" ? "" : Number(e.target.value) }))} />
        </div>
        <div className="field">
          <label htmlFor="mf-fee-dinas">Fee Dinas</label>
          <ThousandsInput id="mf-fee-dinas" disabled={saving || readOnly} value={form.feeDinas} onValueChange={setFee("feeDinas")} />
        </div>
        <div className="field">
          <label htmlFor="mf-fee-sales">Fee Sales</label>
          <ThousandsInput id="mf-fee-sales" disabled={saving || readOnly} value={form.feeSales} onValueChange={setFee("feeSales")} />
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
          canEdit={(f) => !viewOnly && f !== "paguPerItem" && (f !== "feedbackLeader" || user?.role === "LEADER_SPECIALIST")}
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
        <MarginFeeTab detail={detail} readOnly={viewOnly} onSaved={(feeMargin) => patch(() => ({ feeMargin }))} notify={notify} />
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
