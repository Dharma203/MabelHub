"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";

import { useSession } from "@/components/session/SessionProvider";
import { ProductPhotoThumb } from "@/components/ui/product-photo-thumb";
import { ProposalSummary } from "@/components/sales-proposal/proposal-summary";
import { APPROVAL_ROLES, isFinalStatus } from "@/lib/approval-edit";
import {
  categoryLabel,
  categoryProgress,
  groupBySubKategori,
  orderedCategories,
} from "@/lib/e-procurement-approval";
import { normalizeBrandKey } from "@/lib/eproc-product-fields";
import { fmtDate, fmtDateTime } from "@/lib/format-date";
import { formatRupiah } from "@/lib/format-rupiah";
import { withCurrentOption } from "@/lib/qms-tasks";
import { SALES_PROPOSAL_SOURCE, type SalesProposal } from "@/lib/sales-proposal";
import { formatSegmen } from "@/lib/segmen";

import { useQms } from "../qms-context";
import { SphTab } from "./qms-sph-tab";
import { LegacyEmbed } from "../qms-embed";
import { RequestStatusPill } from "../qms-portal-ui";
import { EmptyRow, Panel } from "../qms-ui";

type Item = {
  id?: string;
  merek?: string;
  kategori?: string;
  subKategori?: string;
  spesifikasi?: string;
  qty?: number | string;
  paguPerItem?: number | string;
  hargaTayang?: number | string;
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
};

type Draft = { paguPerItem: string; hargaTayang: string; realisasiPengajuan: string; catatanAdminItem: string };

const ITEM_PILL: Record<string, string> = { done: "completed", cancel: "cancelled", hold: "pending", progress: "progress" };
const amount = (v: number | string | undefined) => (v === "" || v == null ? "" : String(v));
const dash = (v: unknown) => (v === undefined || v === null || v === "" ? "-" : String(v));

function total(a: unknown, b: unknown): string {
  if (a === "" || a == null || b === "" || b == null) return "-";
  const x = Number(a);
  const y = Number(b);
  return Number.isFinite(x) && Number.isFinite(y) ? formatRupiah(x * y) : "-";
}

function SafeLink({ href }: { href?: string }) {
  if (!href) return <>-</>;
  // Tautan berasal dari input pengguna; hanya http(s) yang dijadikan anchor.
  if (!/^https?:\/\//i.test(href.trim())) return <>Tautan tidak valid</>;
  return <a className="link-button" href={href} target="_blank" rel="noreferrer noopener">Buka</a>;
}

function ItemPill({ status }: { status?: string }) {
  return <span className={`badge ${ITEM_PILL[(status ?? "").toLowerCase()] ?? "todo"}`}>{status || "Masuk"}</span>;
}

/** Satu barang: nilai baca-saja, dan pagu/harga tayang/realisasi/catatan bisa dikoreksi lewat Ubah. */
function ItemCard({
  number,
  requestId,
  item,
  photo,
  onSaved,
  notify,
}: {
  number: number;
  requestId: string;
  item: Item;
  photo: { full?: string; thumb?: string };
  onSaved: (saved: Item) => void;
  notify: (m: string) => void;
}) {
  const [draft, setDraft] = useState<Draft | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const base: Draft = {
    paguPerItem: amount(item.paguPerItem),
    hargaTayang: amount(item.hargaTayang),
    realisasiPengajuan: amount(item.realisasiPengajuan),
    catatanAdminItem: item.catatanAdminItem ?? "",
  };
  const cur = draft ?? base;
  const id = (k: keyof Draft) => `ap-${item.id}-${k}`;

  async function save() {
    if (!draft) return;
    setSaving(true);
    setError("");
    try {
      const toNum = (v: string): number | "" => (v === "" ? "" : Number(v));
      const res = await fetch(`/api/e-procurement/requests/${encodeURIComponent(requestId)}/approval`, {
        method: "PATCH",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          item: {
            id: item.id,
            paguPerItem: toNum(draft.paguPerItem),
            hargaTayang: toNum(draft.hargaTayang),
            realisasiPengajuan: toNum(draft.realisasiPengajuan),
            catatanAdminItem: draft.catatanAdminItem,
          },
        }),
      });
      const json = (await res.json().catch(() => ({}))) as { data?: { item: Item }; error?: string };
      if (!res.ok || !json.data) throw new Error(json.error ?? "Gagal menyimpan perubahan");
      setDraft(null);
      onSaved(json.data.item);
      notify("Perubahan barang disimpan");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Gagal menyimpan perubahan");
    } finally {
      setSaving(false);
    }
  }

  const facts: [string, React.ReactNode][] = [
    ["Kategori", dash(item.kategori?.replace(/_/g, " "))],
    ["Spesifikasi", dash(item.spesifikasi)],
    ["Foto Produk", <ProductPhotoThumb key="ph" full={photo.full} thumb={photo.thumb} alt={`foto produk ${item.merek ?? ""}`.trim()} />],
    ["Pagu per Item", formatRupiah(cur.paguPerItem)],
    ["Harga Tayang", formatRupiah(cur.hargaTayang)],
    ["Status Barang", <ItemPill key="st" status={item.statusBarangAdmin} />],
    ["Penyedia", dash(item.perusahaanAdminItem)],
    ["Vendor", dash(item.vendorAdminItem)],
    ["Link Inaproc", <SafeLink key="in" href={item.linkInaproc} />],
    ["Link E-Commerce", <SafeLink key="ec" href={item.linkEcom} />],
    ["Tayang Inaproc", dash(item.tayangInaprocAdmin)],
    ["Realisasi Pengajuan", cur.realisasiPengajuan === "" ? "-" : Number(cur.realisasiPengajuan).toLocaleString("id-ID")],
    ["Total Harga Request", total(cur.paguPerItem, item.qty)],
    ["Total Harga Aktual", total(cur.realisasiPengajuan, cur.hargaTayang)],
  ];

  return (
    <div className="item-card">
      <div className="item-card-head">
        <h3>{number}. {item.subKategori || "Produk"} · {item.merek || "-"} · {item.qty ?? 0} unit</h3>
        {!draft && (
          <button type="button" className="secondary-button" onClick={() => setDraft(base)} aria-label={`Ubah ${item.merek || "barang"}`}>Ubah</button>
        )}
      </div>

      <dl className="kv-grid">
        {facts.map(([k, v]) => <div className="kv" key={k}><dt>{k}</dt><dd>{v}</dd></div>)}
      </dl>
      {!draft && (
        <div className="note-box">
          <span>Catatan barang</span>
          <p>{item.catatanAdminItem || "-"}</p>
        </div>
      )}

      {draft && (
        <div className="item-edit">
          <div className="form-grid">
            {([["paguPerItem", "Pagu per Item (Rp)"], ["hargaTayang", "Harga Tayang (Rp)"], ["realisasiPengajuan", "Realisasi Pengajuan"]] as const).map(([k, label]) => (
              <div className="field" key={k}>
                <label htmlFor={id(k)}>{label}</label>
                <input id={id(k)} type="number" min={0} disabled={saving} value={draft[k]} onChange={(e) => setDraft({ ...draft, [k]: e.target.value })} />
              </div>
            ))}
            <div className="field wide">
              <label htmlFor={id("catatanAdminItem")}>Catatan barang</label>
              <textarea id={id("catatanAdminItem")} rows={3} disabled={saving} value={draft.catatanAdminItem} onChange={(e) => setDraft({ ...draft, catatanAdminItem: e.target.value })} />
            </div>
          </div>
          {error && <div className="error-box" role="alert" style={{ marginTop: 16, marginBottom: 0 }}>{error}</div>}
          <div className="form-actions" style={{ padding: "16px 0 0", border: 0 }}>
            <button type="button" className="secondary-button" disabled={saving} onClick={() => { setDraft(null); setError(""); }}>Batal</button>
            <button type="button" className="primary-button" disabled={saving} onClick={() => void save()}>{saving ? "Menyimpan…" : "Simpan"}</button>
          </div>
        </div>
      )}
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
  const [options, setOptions] = useState<string[]>([]);
  const [value, setValue] = useState(detail.statusAkhir ?? "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const saved = detail.statusAkhir ?? "";

  useEffect(() => {
    const controller = new AbortController();
    (async () => {
      try {
        const res = await fetch("/api/parameters", { cache: "no-store", credentials: "include", signal: controller.signal });
        const json = (await res.json().catch(() => ({}))) as { data?: { status_akhir?: string[] } };
        if (!res.ok) throw new Error();
        setOptions((json.data?.status_akhir ?? []).filter(isFinalStatus));
      } catch {
        if (!controller.signal.aborted) setError("Gagal memuat pilihan status akhir");
      }
    })();
    return () => controller.abort();
  }, []);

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
            {withCurrentOption(options, saved).map((o) => <option key={o} value={o}>{o}</option>)}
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
    ? ["Overview", "Usulan Sales"]
    : ["Overview", "Product Details", "Pricing & Approval", "Approval", "Generate SPH"];
  const progress = categoryProgress(detail.categoryStatuses ?? {});
  const allDone = items.length > 0 && items.every((it) => it.statusBarangAdmin?.toLowerCase() === "done");
  const photoOf = (it: Item) => {
    const k = normalizeBrandKey(it.merek ?? "");
    return { full: detail.brandPhotos?.[k], thumb: detail.brandThumbs?.[k] };
  };
  const onItemSaved = (saved: Item) =>
    patch((d) => ({ items: d.items?.map((x) => (x.id === saved.id ? { ...x, ...saved } : x)) }));

  const overview: [string, React.ReactNode][] = [
    ["Request Number", detail.requestId],
    ["Tanggal Masuk", fmtDateTime(detail.tanggalSubmit)],
    ["Deadline Usulan", fmtDate(detail.deadlineUsulan)],
    ["Requestor", dash(detail.requestor)],
    ["Pemohon", dash(detail.pemohon)],
    ["Segmen", formatSegmen(detail.segmen)],
    ["Lokasi", dash(detail.lokasi)],
    ["Tipe", proposalOnly ? "Usulan Sales" : "Request E-Procurement"],
  ];

  return (
    <Panel
      title={detail.requestId}
      actions={proposalOnly ? undefined : <RequestStatusPill status={detail.statusUsulan} />}
    >
      <div className="tabs" role="tablist">
        {tabs.map((t) => (
          <button key={t} type="button" role="tab" aria-selected={tab === t} className={`tab${tab === t ? " active" : ""}`} onClick={() => setTab(t)}>{t}</button>
        ))}
      </div>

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

      {tab === "Usulan Sales" && detail.usulanSales && (
        <div className="panel-body">
          <LegacyEmbed>
            <ProposalSummary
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
        <div className="table-wrap" tabIndex={0}>
          <table>
            <thead><tr>{["No.", "Sub Kategori", "Brand", "Specification", "Qty", "Pagu per Item", "Harga Tayang", "Status Barang"].map((h) => <th key={h}>{h}</th>)}</tr></thead>
            <tbody>
              {items.length === 0 ? (
                <tr><td colSpan={8}>Belum ada barang.</td></tr>
              ) : groups.flatMap((g) => g.items).map((it, i) => (
                <tr key={it.id ?? i}>
                  <td>{i + 1}</td>
                  <td>{dash(it.subKategori)}</td>
                  <td>{dash(it.merek)}</td>
                  <td style={{ whiteSpace: "normal", minWidth: 280 }}>{dash(it.spesifikasi)}</td>
                  <td>{dash(it.qty)}</td>
                  <td>{formatRupiah(it.paguPerItem)}</td>
                  <td>{formatRupiah(it.hargaTayang)}</td>
                  <td><ItemPill status={it.statusBarangAdmin} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {tab === "Pricing & Approval" && (
        <div>
          {groups.length === 0 ? (
            <EmptyRow text="Belum ada barang." />
          ) : groups.map((g) => (
            <section key={g.subKategori} aria-label={`Sub kategori ${g.subKategori}`}>
              <div className="group-head">
                <h3>{g.subKategori}</h3>
                <span>{g.items.length} barang · {g.totalQty} unit</span>
              </div>
              {g.items.map((it, i) => (
                <ItemCard key={it.id ?? `${g.subKategori}-${i}`} number={i + 1} requestId={detail.requestId} item={it} photo={photoOf(it)} onSaved={onItemSaved} notify={notify} />
              ))}
            </section>
          ))}
        </div>
      )}

      {tab === "Approval" && (
        <ApprovalTab detail={detail} allDone={allDone} onSaved={(statusAkhir) => patch(() => ({ statusAkhir }))} notify={notify} />
      )}

      {tab === "Generate SPH" && <SphTab request={detail} notify={notify} />}

      <div className="form-actions">
        <Link className="secondary-button" href={listHref}>Kembali ke {listLabel}</Link>
      </div>
    </Panel>
  );
}
