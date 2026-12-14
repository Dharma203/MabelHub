"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";

import { normalizeStatus } from "@/lib/e-procurement-status";
import { fmtDate } from "@/lib/format-date";
import { formatRupiah } from "@/lib/format-rupiah";
import { summarizeByStatus, type StatusSummary } from "@/lib/qms-portal";
import { proposalTotal, type SalesProposal } from "@/lib/sales-proposal";

import { DataTable, EmptyRow, Panel } from "./qms-ui";

export type RequestRow = {
  requestId: string;
  requestor?: string;
  pemohon?: string;
  lokasi?: string;
  segmen?: string;
  tanggalSubmit?: string | null;
  deadlineUsulan?: string | null;
  statusUsulan?: string | null;
  statusAkhir?: string | null;
  items?: { qty?: number | string }[];
  usulanSales?: SalesProposal;
};

export type ProposalRow = { requestId: string; source: string; proposal: SalesProposal };

const PAGE_SIZE = 100;
const MAX_PAGES = 5;

type Loaded<T> = { rows: T[]; loading: boolean; error: string; reload: () => void };

/** Ambil semua halaman (maks. 500 baris) dari endpoint daftar yang mengembalikan `data` + `pagination`. */
function useAllPages<T>(buildUrl: (page: number) => string, key: string): Loaded<T> {
  const [rows, setRows] = useState<T[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [nonce, setNonce] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    (async () => {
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
export function useRequestRows(tipe: "request" | "usulan") {
  return useAllPages<RequestRow>(
    (page) => `/api/e-procurement/requests?${new URLSearchParams({ paginated: "1", tipe, page: String(page), pageSize: String(PAGE_SIZE) })}`,
    `requests:${tipe}`,
  );
}

export function useProposalRows() {
  return useAllPages<ProposalRow>(
    (page) => `/api/e-procurement/proposals?${new URLSearchParams({ paginated: "1", page: String(page), pageSize: String(PAGE_SIZE) })}`,
    "proposals",
  );
}

export function LoadState({ state, children }: { state: Loaded<unknown>; children: React.ReactNode }) {
  if (state.loading) return <div className="loading">Memuat data…</div>;
  if (state.error)
    return (
      <div className="error-box" role="alert">
        {state.error}{" "}
        <button type="button" className="link-button" onClick={state.reload}>Coba lagi</button>
      </div>
    );
  return <>{children}</>;
}

const PILL: Record<string, string> = {
  Masuk: "todo",
  Drafting: "progress",
  Hold: "pending",
  Done: "completed",
  Cancel: "cancelled",
};

export function RequestStatusPill({ status }: { status?: string | null }) {
  const label = normalizeStatus(status);
  return <span className={`badge ${PILL[label] ?? "todo"}`}>{label}</span>;
}

const qtyOf = (row: RequestRow) =>
  (row.items ?? []).reduce((sum, it) => sum + (Number(it.qty) || 0), 0);

const itemCountOf = (row: RequestRow) =>
  row.items?.length ? row.items.length : (row.usulanSales?.items.length ?? 0);

const norm = (v: string | undefined | null) => (v ?? "").toLowerCase();

export function SearchBox({ q, setQ, placeholder }: { q: string; setQ: (v: string) => void; placeholder: string }) {
  return (
    <div className="table-tools">
      <label className="search-box">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M10 2a8 8 0 1 0 4.9 14.3l5.4 5.4 1.4-1.4-5.4-5.4A8 8 0 0 0 10 2Zm0 2a6 6 0 1 1 0 12 6 6 0 0 1 0-12Z" /></svg>
        <input aria-label="Cari" placeholder={placeholder} value={q} onChange={(e) => setQ(e.target.value)} />
      </label>
    </div>
  );
}

/** Daftar request/usulan dengan pencarian; baris membuka halaman detail di portal yang sama. */
export function RequestListPanel({
  tipe,
  kicker,
  title,
  detailBase,
  empty,
  actions,
}: {
  tipe: "request" | "usulan";
  kicker: string;
  title: string;
  /** Tanpa ini nomor request tampil sebagai teks biasa (belum ada halaman detail). */
  detailBase?: string;
  empty: string;
  actions?: React.ReactNode;
}) {
  const state = useRequestRows(tipe);
  const [q, setQ] = useState("");
  const rows = useMemo(() => {
    const needle = q.trim().toLowerCase();
    if (!needle) return state.rows;
    return state.rows.filter((r) =>
      [r.requestId, r.requestor, r.pemohon, r.lokasi].some((v) => norm(v).includes(needle)),
    );
  }, [state.rows, q]);

  return (
    <Panel kicker={kicker} title={title} actions={actions}>
      <LoadState state={state}>
        <SearchBox q={q} setQ={setQ} placeholder="Cari nomor, requestor, pemohon, lokasi" />
        <DataTable
          rows={rows}
          rowKey={(r) => r.requestId}
          rowHref={detailBase ? (r) => `${detailBase}/${encodeURIComponent(r.requestId)}` : undefined}
          empty={empty}
          head={["Request", "Requestor", "Pemohon", "Lokasi", "Barang", "Qty", "Tanggal Masuk", "Status"]}
          row={(r) => [
            detailBase ? (
              <Link key="id" className="mono" href={`${detailBase}/${encodeURIComponent(r.requestId)}`}>{r.requestId}</Link>
            ) : (
              <span key="id" className="mono">{r.requestId}</span>
            ),
            r.requestor || "-",
            r.pemohon || "-",
            r.lokasi || "-",
            itemCountOf(r),
            qtyOf(r) || "-",
            fmtDate(r.tanggalSubmit ?? null),
            <RequestStatusPill key="st" status={r.statusUsulan} />,
          ]}
        />
      </LoadState>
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
    <Panel kicker="Pengajuan" title="Usulan Sales" actions={actions}>
      <LoadState state={state}>
        <SearchBox q={q} setQ={setQ} placeholder="Cari nomor usulan, pemohon, sales" />
        <DataTable
          rows={rows}
          rowKey={(r) => r.requestId}
          rowHref={(r) => `/qms/sales/usulan/${encodeURIComponent(r.requestId)}`}
          empty="Belum ada usulan sales."
          head={["No. Request", "No. Surat", "Pemohon", "Sales", "Produk", "Total", "Diubah"]}
          row={(r) => [
            <Link key="id" className="mono" href={`/qms/sales/usulan/${encodeURIComponent(r.requestId)}`}>{r.requestId}</Link>,
            r.proposal.noSurat || "-",
            r.proposal.pemohon || "-",
            r.proposal.sales?.fullName || "-",
            r.proposal.items.length,
            formatRupiah(proposalTotal(r.proposal.items)),
            fmtDate(r.proposal.updatedAt ? String(r.proposal.updatedAt) : null),
          ]}
        />
      </LoadState>
    </Panel>
  );
}

const STAT_TILES = [
  { key: "Masuk", label: "Masuk", hint: "Belum diproses admin", tone: "amber" },
  { key: "Drafting", label: "Drafting", hint: "Sedang dikerjakan", tone: "indigo" },
  { key: "Hold", label: "Hold", hint: "Menunggu informasi", tone: "slate" },
  { key: "Done", label: "Done", hint: "Selesai", tone: "green" },
  { key: "Cancel", label: "Cancel", hint: "Dibatalkan", tone: "red" },
] as const;

const TILE_ICON = "M12 2a10 10 0 1 0 10 10A10 10 0 0 0 12 2Zm1 5v5.4l4 2.4-1 1.7-5-3V7h2Z";

export function StatusTiles({ summary, label }: { summary: StatusSummary; label: string }) {
  return (
    <section className="stats-grid six" aria-label={`Ringkasan ${label}`}>
      <article className="stat-card">
        <div className="stat-icon navy"><svg viewBox="0 0 24 24"><path d="M3 3h2v16h16v2H3V3Zm4 10h3v5H7v-5Zm5-6h3v11h-3V7Zm5 3h3v8h-3v-8Z" /></svg></div>
        <div><p>Total</p><strong>{summary.total}</strong><span className="trend neutral">{label}</span></div>
      </article>
      {STAT_TILES.map((t) => (
        <article key={t.key} className="stat-card">
          <div className={`stat-icon ${t.tone}`}><svg viewBox="0 0 24 24"><path d={TILE_ICON} /></svg></div>
          <div><p>{t.label}</p><strong>{summary[t.key]}</strong><span className="trend neutral">{t.hint}</span></div>
        </article>
      ))}
    </section>
  );
}

/** Dashboard ringkas: kartu status + daftar terbaru dari hasil `useRequestRows`. */
export function PortalDashboard({
  tipe,
  label,
  listTitle,
  listHref,
  detailBase,
  extra,
}: {
  tipe: "request" | "usulan";
  label: string;
  listTitle: string;
  listHref: string;
  detailBase?: string;
  extra?: React.ReactNode;
}) {
  const state = useRequestRows(tipe);
  const summary = useMemo(() => summarizeByStatus(state.rows), [state.rows]);
  const latest = state.rows.slice(0, 6);

  return (
    <LoadState state={state}>
      <StatusTiles summary={summary} label={label} />
      <div className="content-grid">
        <Panel kicker="Terbaru" title={listTitle} actions={<Link className="text-button" href={listHref}>Lihat semua</Link>}>
          {latest.length === 0 ? (
            <EmptyRow text="Belum ada data." />
          ) : (
            latest.map((r) => (
              <div className="list-row" key={r.requestId}>
                <span className="list-dot" />
                <div>
                  {detailBase ? (
                    <Link href={`${detailBase}/${encodeURIComponent(r.requestId)}`}><strong>{r.requestId}</strong></Link>
                  ) : (
                    <strong>{r.requestId}</strong>
                  )}
                  <p>{r.pemohon || r.requestor || "-"} · {r.lokasi || "-"}</p>
                </div>
                <RequestStatusPill status={r.statusUsulan} />
              </div>
            ))
          )}
        </Panel>
        {extra}
      </div>
    </LoadState>
  );
}
