"use client";

import Link from "next/link";
import { useMemo, useState } from "react";

import { EPROC_STATUSES, normalizeStatus } from "@/lib/e-procurement-status";
import { fmtDate } from "@/lib/format-date";
import { overdueCount, pendingApproval, summarizeByStatus, type StatusSummary } from "@/lib/qms-portal";

import { SphChart } from "./sph-chart";
import { LoadState, RequestStatusPill, useRequestRows, type RequestRow } from "./qms-portal-ui";
import { EmptyRow, Panel } from "@/components/ui/panel";
import { ViewSwitch } from "@/components/ui/view-switch";

type Kind = "request" | "usulan";

const KIND: Record<Kind, { label: string; detailBase: string; listHref: string; empty: string }> = {
  request: {
    label: "Request",
    detailBase: "/qms/leader/approval-request",
    listHref: "/qms/leader/approval-menunggu",
    empty: "Tidak ada request yang menunggu.",
  },
  usulan: {
    label: "SPH Mandiri",
    detailBase: "/qms/leader/approval-usulan",
    listHref: "/qms/leader/approval-usulan",
    empty: "Tidak ada SPH Mandiri yang menunggu.",
  },
};

const BAR_TONE: Record<string, string> = {
  Masuk: "#e3a021",
  Drafting: "#4f5bd5",
  Hold: "#94a3b8",
  Done: "#19a974",
  Cancel: "#dc5a5a",
};

const REVIEW_LIMIT = 8;
const isOpen = (r: RequestRow) => {
  const s = normalizeStatus(r.statusUsulan);
  return s !== "Done" && s !== "Cancel";
};
const dueMs = (r: RequestRow) => (r.deadlineUsulan ? new Date(r.deadlineUsulan).getTime() : Infinity);

function Figure({ label, value, note, alert }: { label: string; value: number; note: string; alert?: boolean }) {
  return (
    <div className="figure">
      <span className="figure-label">{label}</span>
      <strong className={alert && value > 0 ? "figure-value alert" : "figure-value"}>{value}</strong>
      <span className="figure-note">{note}</span>
    </div>
  );
}

function StatusBars({ title, summary }: { title: string; summary: StatusSummary }) {
  return (
    <div className="status-bars">
      <p className="status-bars-title">{title} <span>({summary.total})</span></p>
      {EPROC_STATUSES.map((status) => {
        const count = summary[status];
        const pct = summary.total ? Math.round((count / summary.total) * 100) : 0;
        return (
          <div className="status-bar-row" key={status}>
            <span>{status}</span>
            <div className="bar" aria-hidden="true"><span style={{ width: `${pct}%`, background: BAR_TONE[status] }} /></div>
            <strong>{count}</strong>
          </div>
        );
      })}
    </div>
  );
}

export function LeaderDashboard() {
  const requests = useRequestRows("request");
  const usulan = useRequestRows("usulan");
  const [kind, setKind] = useState<Kind>("request");
  // Waktu dasar deadline; dibekukan saat dashboard dibuka.
  const [nowMs] = useState(() => Date.now());

  const data = useMemo(() => {
    const reqSummary = summarizeByStatus(requests.rows);
    const usuSummary = summarizeByStatus(usulan.rows);
    const review = (rows: RequestRow[]) =>
      rows
        .filter(isOpen)
        .sort((a, b) => dueMs(a) - dueMs(b))
        .slice(0, REVIEW_LIMIT);
    return {
      reqSummary,
      usuSummary,
      overdue: overdueCount(requests.rows, nowMs) + overdueCount(usulan.rows, nowMs),
      done: reqSummary.Done + usuSummary.Done,
      cancelled: reqSummary.Cancel + usuSummary.Cancel,
      review: { request: review(requests.rows), usulan: review(usulan.rows) },
      pending: { request: pendingApproval(reqSummary), usulan: pendingApproval(usuSummary) },
    };
  }, [requests.rows, usulan.rows, nowMs]);

  const state = {
    rows: [],
    loading: requests.loading || usulan.loading,
    error: requests.error || usulan.error,
    reload: () => {
      requests.reload();
      usulan.reload();
    },
  };
  const active = KIND[kind];
  const KIND_OPTIONS = (Object.keys(KIND) as Kind[]).map((k) => ({ value: k, label: KIND[k].label }));
  const rows = data.review[kind];

  return (
    <LoadState state={state}>
      <Panel title="Ringkasan Approval">
        <div className="figure-band">
          <Figure label="Request menunggu" value={data.pending.request} note={`dari ${data.reqSummary.total} request`} />
          <Figure label="SPH Mandiri menunggu" value={data.pending.usulan} note={`dari ${data.usuSummary.total} SPH`} />
          <Figure label="Lewat deadline" value={data.overdue} note="masih berjalan" alert />
          <Figure label="Selesai" value={data.done} note={`${data.cancelled} dibatalkan`} />
        </div>
      </Panel>

      <div className="content-grid">
        <Panel
          title="Perlu Ditinjau"
          actions={
            <ViewSwitch label="Jenis pengajuan" value={kind} onChange={setKind} options={KIND_OPTIONS.map((o) => ({ ...o, label: `${o.label} (${data.pending[o.value]})` }))} />
          }
        >
          {rows.length === 0 ? (
            <EmptyRow text={active.empty} />
          ) : (
            rows.map((r) => {
              const late = dueMs(r) < nowMs;
              return (
                <div className="list-row review-row" key={r.requestId}>
                  <div>
                    <Link href={`${active.detailBase}/${encodeURIComponent(r.requestId)}`}><strong>{r.requestId}</strong></Link>
                    <p>{r.pemohon || r.requestor || "-"} · {r.lokasi || "-"}</p>
                  </div>
                  <div className="review-meta">
                    <span className={late ? "due late" : "due"}>{r.deadlineUsulan ? `${late ? "Lewat " : "Deadline "}${fmtDate(r.deadlineUsulan)}` : "Tanpa deadline"}</span>
                    <RequestStatusPill status={r.statusUsulan} />
                  </div>
                </div>
              );
            })
          )}
          <div className="panel-foot">
            <Link className="text-button" href={active.listHref}>Lihat semua {active.label.toLowerCase()}</Link>
          </div>
        </Panel>

        <Panel title="Komposisi Status">
          <div className="panel-body status-stack">
            <StatusBars title="Request" summary={data.reqSummary} />
            <StatusBars title="SPH Mandiri" summary={data.usuSummary} />
          </div>
        </Panel>
      </div>

      <SphChart />
    </LoadState>
  );
}
