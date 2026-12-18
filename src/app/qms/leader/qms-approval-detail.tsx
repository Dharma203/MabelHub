"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";

import { useSession } from "@/components/session/SessionProvider";
import { ProposalSummary } from "@/components/sales-proposal/proposal-summary";
import { APPROVAL_ROLES, PROPOSAL_STATUS_BY_FINAL, QMS_FINAL_STATUSES } from "@/lib/approval-edit";
import {
  categoryLabel,
  categoryProgress,
  groupBySubKategori,
  orderedCategories,
} from "@/lib/e-procurement-approval";
import { fmtDate, fmtDateTime } from "@/lib/format-date";
import { withCurrentOption, type QmsRequestItem } from "@/lib/qms-tasks";
import { SALES_PROPOSAL_SOURCE, defaultTerms, proposalQuotationItems, type SalesProposal } from "@/lib/sales-proposal";
import { formatSegmen } from "@/lib/segmen";

import { useQms } from "../qms-context";
import { TermsPicker } from "@/components/sales-proposal/terms-picker";
import { useSupplierOptions } from "@/hooks/use-supplier-options";
import { supplierKategoriFor } from "@/lib/supplier";
import { ProductDetailsTable } from "../product-details-table";
import { VendorModal } from "../vendor-modal";
import { useBrandPhotos } from "../use-brand-photos";
import { SphTab } from "./qms-sph-tab";
import { RequestStatusPill } from "../qms-portal-ui";
import { LegacyEmbed } from "@/components/ui/legacy-embed";
import { EmptyRow, Panel } from "@/components/ui/panel";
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
  hargaPenawaran?: number | string;
  linkInaproc?: string;
  linkEcom?: string;
  statusBarangAdmin?: string;
  tayangInaprocAdmin?: string;
  catatanAdminItem?: string;
  perusahaanAdminItem?: string;
  vendorAdminItem?: string;
  realisasiPengajuan?: number | string;
};

type Claim = { group: string; fullName: string; takenAt?: string | null; draftingStartedAt: string | null };

type Detail = {
  requestId: string;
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

const dash = (v: unknown) => (v === undefined || v === null || v === "" ? "-" : String(v));

const TEXT_FIELDS = ["spesifikasi", "perusahaanAdminItem", "vendorAdminItem", "linkInaproc", "linkEcom", "tayangInaprocAdmin", "statusBarangAdmin"];

const withoutKey = <T,>(o: Record<string, T>, k: string) => Object.fromEntries(Object.entries(o).filter(([key]) => key !== k));

/** T&C surat penawaran (SPH) request ini; pilihannya sama dengan SPH Mandiri dan tersimpan di request. */
function TermsTab({ detail, saved, onSaved, notify }: { detail: Detail; saved: string[]; onSaved: (terms: string[]) => void; notify: (m: string, tone?: "success" | "error") => void }) {
  const [terms, setTerms] = useState<string[]>(saved);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const clean = terms.map((t) => t.trim()).filter(Boolean);
  const dirty = JSON.stringify(clean) !== JSON.stringify(saved);

  async function save() {
    setSaving(true);
    setError("");
    try {
      const res = await fetch(`/api/e-procurement/requests/${encodeURIComponent(detail.requestId)}/approval`, {
        method: "PATCH",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ terms: clean }),
      });
      const json = (await res.json().catch(() => ({}))) as { data?: { terms: string[] }; error?: string };
      if (!res.ok || !json.data) throw new Error(json.error ?? "Gagal menyimpan Term & Condition");
      onSaved(json.data.terms);
      setTerms(json.data.terms);
      notify("Term & Condition disimpan");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Gagal menyimpan Term & Condition");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="panel-body">
      <h3 className="form-section">Term &amp; Condition Surat Penawaran</h3>
      <p className="section-note">Dipakai di surat penawaran (tab Generate SPH). Pilihannya sama dengan SPH Mandiri.</p>
      <LegacyEmbed>
        <TermsPicker value={terms} onChange={setTerms} />
      </LegacyEmbed>
      {error && <div className="error-box" role="alert" style={{ marginTop: 16, marginBottom: 0 }}>{error}</div>}
      <div className="form-actions" style={{ padding: "20px 0 0", border: 0 }}>
        <button type="button" className="primary-button" disabled={saving || !dirty} onClick={() => void save()}>
          {saving ? "Menyimpan…" : "Simpan Term & Condition"}
        </button>
      </div>
    </div>
  );
}

/** Approval akhir: status akhir hanya bisa diisi setelah semua barang Done. */
function ApprovalTab({
  detail,
  allDone,
  onSaved,
  notify,
}: {
  detail: Detail;
  allDone: boolean;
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
          <select id="final-status" disabled={!allDone || saving} value={value} onChange={(e) => setValue(e.target.value)}>
            <option value="">Belum dipilih</option>
            {withCurrentOption([...QMS_FINAL_STATUSES], saved).map((o) => <option key={o} value={o}>{o}</option>)}
          </select>
          {!allDone && <p className="field-hint">Terkunci. Semua barang harus Done dulu.</p>}
        </div>
      </div>
      {error && <div className="error-box" role="alert" style={{ marginTop: 16, marginBottom: 0 }}>{error}</div>}
      <div className="form-actions" style={{ padding: "20px 0 0", border: 0 }}>
        <button type="button" className="primary-button" disabled={!allDone || saving || value === saved} onClick={() => void save()}>
          {saving ? "Menyimpan…" : "Simpan Status"}
        </button>
      </div>
    </div>
  );
}

export function QmsApprovalDetail({ listHref, listLabel }: { listHref: string; listLabel: string }) {
  const { requestId: raw } = useParams<{ requestId: string }>();
  const requestId = decodeURIComponent(raw ?? "");
  const { user, loading: sessionLoading } = useSession();
  const { notify } = useQms();
  const allowed = !!user && APPROVAL_ROLES.includes(user.role);

  const [reloadKey, setReloadKey] = useState(0);
  const [result, setResult] = useState<{ key: string; detail: Detail | null; error: string } | null>(null);
  const [tab, setTab] = useState("Overview");
  const [openItem, setOpenItem] = useState<string | null>(null);
  const [vendorFor, setVendorFor] = useState<{ id: string; company: string; kategori: string } | null>(null);
  const [edits, setEdits] = useState<Record<string, Record<string, string | number>>>({});
  const [savingId, setSavingId] = useState("");
  const [itemError, setItemError] = useState("");
  const { photos, photoBusy, pick, input: photoInput } = useBrandPhotos(`/api/e-procurement/requests/${encodeURIComponent(requestId)}`, tab === "Product Details", notify);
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
    for (const it of items) if (it.perusahaanAdminItem) void loadVendors(it.perusahaanAdminItem);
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
  const tabs = proposalOnly
    ? ["Overview", "SPH Mandiri", "Term & Condition", "Approval", "Generate SPH"]
    : ["Overview", "Product Details", "Term & Condition", "Approval", "Generate SPH"];
  // SPH Mandiri murni: barang dan T&C surat penawaran berasal dari usulannya.
  const sphTerms = (proposalOnly ? detail.usulanSales?.terms : detail.termsSph) ?? defaultTerms();
  const sphRequest = proposalOnly && detail.usulanSales
    ? { ...detail, items: proposalQuotationItems(detail.usulanSales), termsSph: sphTerms }
    : detail;
  const progress = categoryProgress(detail.categoryStatuses ?? {});
  const allDone = proposalOnly || items.length > 0 && items.every((it) => it.statusBarangAdmin?.toLowerCase() === "done");
  const onItemSaved = (saved: Item) =>
    patch((d) => ({ items: d.items?.map((x) => (x.id === saved.id ? { ...x, ...saved } : x)) }));

  /** Simpan koreksi satu barang (harga, qty, catatan, isian teks, status) lewat endpoint approval. */
  const saveItem = async (it: Item, id: string, extra: Record<string, string | number> = {}) => {
    const e = { ...edits[id], ...extra };
    const num = (f: keyof Item) => {
      const v = e[f] ?? it[f];
      return v === "" || v == null ? "" : Number(v);
    };
    setSavingId(id);
    setItemError("");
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
            catatanAdminItem: String(e.catatanAdminItem ?? it.catatanAdminItem ?? ""),
            ...Object.fromEntries(TEXT_FIELDS.filter((f) => e[f] !== undefined).map((f) => [f, String(e[f])])),
          },
        }),
      });
      const json = (await res.json().catch(() => ({}))) as { data?: { item: Item }; error?: string };
      if (!res.ok || !json.data) throw new Error(json.error ?? "Gagal menyimpan perubahan");
      onItemSaved(json.data.item);
      setEdits((e) => withoutKey(e, id));
      notify("Perubahan barang disimpan");
    } catch (err) {
      setItemError(err instanceof Error ? err.message : "Gagal menyimpan perubahan");
    } finally {
      setSavingId("");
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
      actions={<RequestStatusPill status={detail.statusUsulan} />}
    >
      <Tabs tabs={tabs} value={tab} onChange={setTab} />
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
              <div className="bar" aria-label={`${progress.percent} persen selesai`}><span style={{ width: `${progress.percent}%` }} /></div>
              <div className="table-wrap" tabIndex={0} style={{ marginTop: 16 }}>
                <table>
                  <thead><tr>{["Kategori", "Barang", "Total Qty", "Dikerjakan Oleh", "Status"].map((h) => <th key={h}>{h}</th>)}</tr></thead>
                  <tbody>
                    {categories.length === 0 ? (
                      <tr><td colSpan={5}>Belum ada kategori.</td></tr>
                    ) : categories.map((c) => (
                      <tr key={c.group}>
                        <td>{categoryLabel(c.group)}</td>
                        <td>{c.count}</td>
                        <td>{c.qty}</td>
                        <td>
                          {c.claim
                            ? `${c.claim.fullName}${c.claim.takenAt || c.claim.draftingStartedAt ? `, sejak ${fmtDateTime(c.claim.takenAt ?? c.claim.draftingStartedAt)}` : ""}`
                            : "Belum dikerjakan"}
                        </td>
                        <td><RequestStatusPill status={c.status} /></td>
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
              onSaved={(usulanSales) => {
                patch(() => ({ usulanSales }));
                notify("Penawaran disimpan");
              }}
            />
          </LegacyEmbed>
        </div>
      )}

      {tab === "Product Details" && (
        <ProductDetailsTable
          items={groups.flatMap((g) => g.items) as QmsRequestItem[]}
          showCategory
          openItem={openItem}
          onToggle={(id) => setOpenItem(openItem === id ? null : id)}
          locked={false}
          busy={savingId !== ""}
          value={(id, field, fallback) => edits[id]?.[field] ?? (fallback as string | number | undefined) ?? ""}
          setField={(id, patch) => setEdits((e) => ({ ...e, [id]: { ...e[id], ...patch } }))}
          canEdit={() => true}
          onStatus={(id, st) => {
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
          onAddVendor={(id, company, itemCategory) => setVendorFor({ id, company, kategori: supplierKategoriFor(itemCategory) })}
          footer={(it, id) =>
            edits[id] ? (
              <div className="form-actions" style={{ padding: "16px 0 0", border: 0 }}>
                {itemError && savingId === "" && <span role="alert" style={{ alignSelf: "center", color: "var(--red)", fontSize: 12 }}>{itemError}</span>}
                <button type="button" className="secondary-button" disabled={savingId !== ""} onClick={() => setEdits((e) => withoutKey(e, id))}>Batal</button>
                <button type="button" className="primary-button" disabled={savingId !== ""} onClick={() => void saveItem(it, id)}>{savingId === id ? "Menyimpan…" : "Simpan"}</button>
              </div>
            ) : null
          }
        />
      )}

      {tab === "Approval" && (
        <ApprovalTab detail={detail} allDone={allDone} onSaved={(statusAkhir) =>
            patch(() => ({ statusAkhir, ...(proposalOnly ? { statusUsulan: PROPOSAL_STATUS_BY_FINAL[statusAkhir] ?? null } : {}) }))
          } notify={notify} />
      )}

      {tab === "Term & Condition" && (
        <TermsTab
          detail={detail}
          saved={sphTerms}
          onSaved={(terms) =>
            patch((d) => (proposalOnly && d.usulanSales ? { usulanSales: { ...d.usulanSales, terms } } : { termsSph: terms }))
          }
          notify={notify}
        />
      )}

      {tab === "Generate SPH" && <SphTab request={sphRequest} notify={notify} />}

      <div className="form-actions">
        <Link className="secondary-button" href={listHref}>Kembali ke {listLabel}</Link>
      </div>
    </Panel>
  );
}
