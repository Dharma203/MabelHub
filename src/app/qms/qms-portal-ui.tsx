"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { BsFillDiagram2Fill, BsPencilSquare } from "react-icons/bs";

import { downloadProposalPdf } from "@/components/sales-proposal/proposal-preview";
import { AsyncState } from "@/components/ui/async-state";
import { DataTable } from "@/components/ui/data-table";
import { ClipText } from "@/components/ui/clip-text";
import { EmptyRow, Panel } from "@/components/ui/panel";
import { SearchBox } from "@/components/ui/search-box";
import { StatGrid } from "@/components/ui/stat-grid";
import { ToneBadge, type BadgeTone } from "@/components/ui/tone-badge";
import { normalizeStatus } from "@/lib/e-procurement-status";
import { fmtDate } from "@/lib/format-date";
import { formatRupiah } from "@/lib/format-rupiah";
import { NEGOTIATION_LABELS, type NegotiationStatus } from "@/lib/procurement";
import { summarizeByStatus, type StatusSummary } from "@/lib/qms-portal";
import { proposalTotal, type SalesProposal } from "@/lib/sales-proposal";

import { ItemDoneBar, STATUS_ICON } from "./qms-ui";
import { RequestFlowModal } from "./request-flow-modal";
import { RequestRecap } from "./request-recap";
import { SphDownloadButton } from "./sph-download-button";


/** Proyek MPMS yang memakai SPH suatu request. */
type ProjectNote = { code: string; nama: string; status: NegotiationStatus };

const ProjectNotes = ({ projects }: { projects?: ProjectNote[] }) =>
  projects?.map((p) => (
    <span key={p.code} className="cell-note">
      Proyek {p.nama} · {p.code} · {NEGOTIATION_LABELS[p.status]}
    </span>
  ));

export type RequestRow = {
  requestId: string;
  projects?: ProjectNote[];
  requestor?: string;
  pemohon?: string;
  lokasi?: string;
  segmen?: string;
  tanggalSubmit?: string | null;
  deadlineUsulan?: string | null;
  statusUsulan?: string | null;
  statusAkhir?: string | null;
  /** Nomor surat SPH sudah terbit (eproc_quotations). */
  sphGenerated?: boolean;
  categoryStatuses?: Record<string, string>;
  items?: {
    id?: string;
    kategori?: string;
    subKategori?: string;
    merek?: string;
    spesifikasi?: string;
    paguPerItem?: number | string;
    qty?: number | string;
    statusBarangAdmin?: string;
    realisasiPengajuan?: number | string;
  }[];
  usulanSales?: SalesProposal;
  klpd?: string;
  catatan?: string;
  bendera?: string;
  sphReleasedAt?: string | null;
  updatedAt?: string | null;
};

export type ProposalRow = { requestId: string; source: string; proposal: SalesProposal; projects?: ProjectNote[] };

const PAGE_SIZE = 100;
const MAX_PAGES = 5;

type Loaded<T> = { rows: T[]; loading: boolean; error: string; reload: () => void };

/** Ambil semua halaman (maks. 500 baris) dari endpoint daftar yang mengembalikan `data` + `pagination`. */
function useAllPages<T>(buildUrl: (page: number) => string, key: string): Loaded<T> {
  // key kosong = tidak perlu memuat apa pun.
  const [rows, setRows] = useState<T[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [nonce, setNonce] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    (async () => {
      if (!key) return setLoading(false);
      setLoading(true);
      setError("");
      try {
        const all: T[] = [];
        for (let page = 1; page <= MAX_PAGES; page++) {
          const res = await fetch(buildUrl(page), { cache: "no-store", credentials: "include", signal: controller.signal });
          const json = (await res.json().catch(() => ({}))) as {
            data?: T[];
            pagination?: { totalPages: number };
            error?: string;
          };
          if (!res.ok) throw new Error(json.error ?? "Gagal memuat data");
          all.push(...(json.data ?? []));
          if (page >= (json.pagination?.totalPages ?? 1)) break;
        }
        setRows(all);
      } catch (e) {
        if (e instanceof DOMException && e.name === "AbortError") return;
        setError(e instanceof Error ? e.message : "Gagal memuat data");
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    })();
    return () => controller.abort();
    // buildUrl hanya bergantung pada `key`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, nonce]);

  const reload = useCallback(() => setNonce((n) => n + 1), []);
  return { rows, loading, error, reload };
}

/** Request (`tipe=request`) atau usulan sales (`tipe=usulan`) yang terlihat oleh pengguna ini. */
export function useRequestRows(tipe: "request" | "usulan", enabled = true) {
  return useAllPages<RequestRow>(
    (page) => `/api/e-procurement/requests?${new URLSearchParams({ paginated: "1", tipe, ...(tipe === "usulan" ? { includeProposals: "1" } : {}), page: String(page), pageSize: String(PAGE_SIZE) })}`,
    enabled ? `requests:${tipe}` : "",
  );
}

export function useProposalRows() {
  return useAllPages<ProposalRow>(
    (page) => `/api/e-procurement/proposals?${new URLSearchParams({ paginated: "1", page: String(page), pageSize: String(PAGE_SIZE) })}`,
    "proposals",
  );
}

function EditAction({ href, requestId }: { href: string | null; requestId: string }) {
  if (!href) {
    return (
      <button type="button" className="icon-button" disabled aria-label={`Edit ${requestId}`} title="Request sudah diambil admin, tidak bisa diubah">
        <BsPencilSquare className="size-4" aria-hidden />
      </button>
    );
  }
  return (
    <Link className="icon-button act-edit" href={href} aria-label={`Edit ${requestId}`} title="Edit">
      <BsPencilSquare className="size-4" aria-hidden />
    </Link>
  );
}

export function LoadState({ state, children }: { state: Loaded<unknown>; children: React.ReactNode }) {
  return <AsyncState loading={state.loading} error={state.error} onRetry={state.reload}>{children}</AsyncState>;
}

const PILL: Record<string, BadgeTone> = {
  Masuk: "todo",
  Drafting: "progress",
  Proses: "processing",
  Hold: "pending",
  Done: "completed",
  Cancel: "cancelled",
  Revisi: "progress",
};

export function RequestStatusPill({ status }: { status?: string | null }) {
  const label = normalizeStatus(status);
  return <ToneBadge tone={PILL[label] ?? "todo"}>{label}</ToneBadge>;
}

const FINAL_TONE: Record<string, BadgeTone> = {
  "RILIS SPH": "completed",
  "PARTIAL SPH": "progress",
  REVISI: "progress",
  HOLD: "pending",
  CANCEL: "cancelled",
};

/** Status Akhir request (otomatis dari approval barang) sebagai lencana; "-" bila belum ada. */
export function FinalStatusPill({ status }: { status?: string | null }) {
  const label = String(status ?? "").trim();
  return label ? <ToneBadge tone={FINAL_TONE[label] ?? "todo"}>{label}</ToneBadge> : <>-</>;
}

const canDownloadSph = (r: RequestRow) => !!r.sphGenerated && ["RILIS SPH", "PARTIAL SPH"].includes(String(r.statusAkhir));

const qtyOf = (row: RequestRow) =>
  (row.items ?? []).reduce((sum, it) => sum + (Number(it.qty) || 0), 0);

const itemCountOf = (row: RequestRow) =>
  row.items?.length ? row.items.length : (row.usulanSales?.items.length ?? 0);

const norm = (v: string | undefined | null) => (v ?? "").toLowerCase();

/** Nomor request yang harus langsung terbuka (?open=...), mis. dari notifikasi. Dibaca di klien setelah data siap. */
function openParam(): string {
  return typeof window === "undefined" ? "" : (new URLSearchParams(window.location.search).get("open") ?? "");
}

/** Daftar request/usulan dengan pencarian; baris membuka halaman detail di portal yang sama. */
export function RequestListPanel({
  tipe,
  kicker,
  title,
  detailBase,
  empty,
  actions,
  approvalColumns,
  approvalStatusColumn,
  viewHref,
  editHref,
  filter,
  hideStatus,
  expandable,
  sphDownload,
  flow,
}: {
  tipe: "request" | "usulan";
  kicker: string;
  title: string;
  /** Tanpa ini nomor request tampil sebagai teks biasa (belum ada halaman detail). */
  detailBase?: string;
  empty: string;
  actions?: React.ReactNode;
  /** Halaman approval request: "Status Usulan" dan "Status Akhir". */
  approvalColumns?: boolean;
  /** Kolom "Status Approval" (hasil approval Leader, dari status akhir) di kanan Status. */
  approvalStatusColumn?: boolean;
  /** Tujuan klik baris/nomor request; bawaannya `${detailBase}/${id}`. */
  viewHref?: (r: RequestRow) => string;
  /** Menambah kolom Actions berisi tombol Edit; null = request tidak bisa diedit. */
  editHref?: (r: RequestRow) => string | null;
  /** Hanya baris yang lolos filter yang ditampilkan. */
  filter?: (r: RequestRow) => boolean;
  hideStatus?: boolean;
  /** Baris membuka rekap data di tempat; halaman detail/revisi lewat ikon edit. */
  expandable?: boolean;
  /** Kolom "SPH" berisi tombol unduh PDF untuk request yang SPH-nya sudah digenerate. */
  sphDownload?: boolean;
  /** Ikon diagram di kolom aksi yang membuka alur pengerjaan request. */
  flow?: boolean;
}) {
  const state = useRequestRows(tipe);
  const hrefOf = viewHref ?? (detailBase ? (r: RequestRow) => `${detailBase}/${encodeURIComponent(r.requestId)}` : undefined);
  const [q, setQ] = useState("");
  const [flowRow, setFlowRow] = useState<RequestRow | null>(null);
  const hasActions = !!(flow || editHref || expandable);
  const rows = useMemo(() => {
    const needle = q.trim().toLowerCase();
    const base = filter ? state.rows.filter(filter) : state.rows;
    if (!needle) return base;
    return base.filter((r) =>
      [r.requestId, r.requestor, r.pemohon, r.lokasi].some((v) => norm(v).includes(needle)),
    );
    // filter berupa fungsi modul yang stabil dari pemanggil.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.rows, q]);

  return (
    <Panel kicker={kicker} title={title} actions={actions}>
      <LoadState state={state}>
        <SearchBox value={q} onChange={setQ} placeholder="Cari nomor, requestor, pemohon, lokasi" />
        <DataTable
          rows={rows}
          rowKey={(r) => r.requestId}
          rowHref={expandable ? undefined : hrefOf}
          expand={expandable ? (r) => <RequestRecap row={r} /> : undefined}
          initialExpanded={expandable ? openParam() : undefined}
          empty={empty}
          head={["Request", "Requestor", "Pemohon", "Lokasi", "Barang", "Qty", ...(tipe === "request" ? ["Item Done"] : []), "Tanggal Masuk", ...(hideStatus ? [] : [approvalColumns ? "Status Usulan" : "Status"]), ...(approvalColumns ? ["Status Akhir"] : []), ...(approvalStatusColumn ? ["Status Approval"] : []), ...(sphDownload ? ["SPH"] : []), ...(hasActions ? ["Actions"] : [])]}
          row={(r) => [
            <span key="id">
              {hrefOf && !expandable ? (
                <Link className="mono" href={hrefOf(r)}>{r.requestId}</Link>
              ) : (
                <span className="mono">{r.requestId}</span>
              )}
              <ProjectNotes projects={r.projects} />
            </span>,
            <ClipText key="rq">{r.requestor}</ClipText>,
            <ClipText key="pm">{r.pemohon}</ClipText>,
            <ClipText key="lk">{r.lokasi}</ClipText>,
            itemCountOf(r),
            qtyOf(r) || "-",
            ...(tipe === "request" ? [<ItemDoneBar key="done" items={r.items ?? []} />] : []),
            fmtDate(r.tanggalSubmit ?? null),
            ...(hideStatus ? [] : [<RequestStatusPill key="st" status={r.statusUsulan} />]),
            ...(approvalColumns ? [<FinalStatusPill key="fa" status={r.statusAkhir} />] : []),
            ...(approvalStatusColumn ? [<FinalStatusPill key="ap" status={r.statusAkhir} />] : []),
            ...(sphDownload ? [<div key="sph" className="row-actions row-sph">{canDownloadSph(r) ? <SphDownloadButton requestId={r.requestId} iconOnly /> : "-"}</div>] : []),
            ...(hasActions
              ? [
                  <div key="actions" className="row-actions">
                    {flow && (
                      <button type="button" className="icon-button act-flow" onClick={() => setFlowRow(r)} aria-label={`Alur pengerjaan ${r.requestId}`} title="Alur pengerjaan">
                        <BsFillDiagram2Fill className="size-4" aria-hidden />
                      </button>
                    )}
                    {editHref && <EditAction href={editHref(r)} requestId={r.requestId} />}
                    {expandable && detailBase && (
                      <Link className="icon-button act-edit" href={`${detailBase}/${encodeURIComponent(r.requestId)}?ubah=1`} aria-label={`Revisi data ${r.requestId}`} title="Revisi data">
                        <BsPencilSquare className="size-4" aria-hidden />
                      </Link>
                    )}
                  </div>,
                ]
              : []),
          ]}
        />
      </LoadState>
      {flowRow && <RequestFlowModal row={flowRow} onClose={() => setFlowRow(null)} />}
    </Panel>
  );
}

export function ProposalListPanel({ actions }: { actions?: React.ReactNode }) {
  const state = useProposalRows();
  const [q, setQ] = useState("");
  const rows = useMemo(() => {
    const needle = q.trim().toLowerCase();
    if (!needle) return state.rows;
    return state.rows.filter((r) =>
      [r.requestId, r.proposal.noSurat, r.proposal.pemohon, r.proposal.sales?.fullName].some((v) => norm(v).includes(needle)),
    );
  }, [state.rows, q]);

  return (
    <Panel kicker="SPH" title="SPH Mandiri" actions={actions}>
      <LoadState state={state}>
        <SearchBox value={q} onChange={setQ} placeholder="Cari nomor, pemohon, sales" />
        <DataTable
          rows={rows}
          rowKey={(r) => r.requestId}
          expand={(r) => <ProposalRecap proposal={r.proposal} requestId={r.requestId} />}
          initialExpanded={openParam()}
          empty="Belum ada SPH Mandiri."
          head={["No. Request", "No. Surat", "Pemohon", "Sales", "Produk", "Total", "Diubah", "Download"]}
          row={(r) => [
            <span key="id">
              <Link className="mono" href={`/qms/sales/usulan/${encodeURIComponent(r.requestId)}`}>{r.requestId}</Link>
              <ProjectNotes projects={r.projects} />
            </span>,
            r.proposal.noSurat || "-",
            <ClipText key="pm">{r.proposal.pemohon}</ClipText>,
            r.proposal.sales?.fullName || "-",
            r.proposal.items.length,
            formatRupiah(proposalTotal(r.proposal.items)),
            fmtDate(r.proposal.updatedAt ? String(r.proposal.updatedAt) : null),
            <div key="dl" className="row-actions">
              <SphDownloadButton requestId={r.requestId} iconOnly onDownload={() => downloadProposalPdf(r.requestId, r.proposal)} />
            </div>,
          ]}
        />
      </LoadState>
    </Panel>
  );
}

function ProposalRecap({ proposal, requestId }: { proposal: SalesProposal; requestId: string }) {
  return (
    <div style={{ whiteSpace: "normal" }}>
      <table className="recap-table stack" style={{ marginTop: 4 }}>
        <thead><tr>{["Produk", "Qty", "Harga", "Subtotal"].map((h) => <th key={h}>{h}</th>)}</tr></thead>
        <tbody>
          {proposal.items.map((it, i) => (
            <tr key={it.id ?? i}>
              <td data-label="Produk" data-primary="">{it.nama || "-"}</td>
              <td data-label="Qty">{it.qty}</td>
              <td data-label="Harga">{formatRupiah(it.harga)}</td>
              <td data-label="Subtotal">{formatRupiah(it.harga * it.qty)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p style={{ margin: "12px 0 0" }}>
        <Link className="text-button" href={`/qms/sales/usulan/${encodeURIComponent(requestId)}`}>Buka detail SPH Mandiri →</Link>
      </p>
    </div>
  );
}

const STAT_TILES = [
  { key: "Masuk", hint: "Belum diproses admin", tone: "amber" },
  { key: "Drafting", hint: "Sedang dikerjakan", tone: "indigo" },
  { key: "Proses", hint: "Sebagian barang selesai", tone: "violet" },
  { key: "Hold", hint: "Menunggu informasi", tone: "slate" },
  { key: "Done", hint: "Selesai", tone: "green" },
  { key: "Cancel", hint: "Dibatalkan", tone: "red" },
] as const;

const TOTAL_ICON = "M3 3h2v16h16v2H3V3Zm4 10h3v5H7v-5Zm5-6h3v11h-3V7Zm5 3h3v8h-3v-8Z";

export function StatusTiles({ summary, label }: { summary: StatusSummary; label: string }) {
  return (
    <StatGrid
      label={`Ringkasan ${label}`}
      items={[
        { label: "Total", value: summary.total, hint: label, tone: "navy", icon: TOTAL_ICON },
        ...STAT_TILES.map((t) => ({ label: t.key, value: summary[t.key], hint: t.hint, tone: t.tone, icon: STATUS_ICON[t.key] })),
      ]}
    />
  );
}
