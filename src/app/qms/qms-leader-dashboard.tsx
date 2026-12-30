"use client";

import Link from "next/link";
import { useMemo, useState } from "react";

import { ClipText } from "@/components/ui/clip-text";
import { normalizeStatus } from "@/lib/e-procurement-status";
import { fmtDate } from "@/lib/format-date";
import { isPastDeadline, overdueCount, pendingApproval, salesContribution, summarizeByStatus, SUMMARY_STATUSES } from "@/lib/qms-portal";

import { SphChart } from "./sph-chart";
import { LoadState, RequestStatusPill, useRequestRows, type RequestRow } from "./qms-portal-ui";
import { DataTable } from "@/components/ui/data-table";
import { Panel } from "@/components/ui/panel";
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
  Proses: "#8b5cf6",
  Hold: "#94a3b8",
  Done: "#19a974",
  Cancel: "#dc5a5a",
};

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

type Bar = { label: string; count: number; color: string };

function StatusBars({ title, total, bars, wide }: { title: string; total: number; bars: Bar[]; wide?: boolean }) {
  return (
    <div className="status-bars">
      <p className="status-bars-title">{title} <span>({total})</span></p>
      {bars.map(({ label, count, color }) => (
        <div className={wide ? "status-bar-row sales-bar-row" : "status-bar-row"} key={label}>
          <span className={wide ? "sales-name" : undefined} title={label}>{label}</span>
          <div className="bar" aria-hidden="true"><span style={{ width: `${total ? Math.round((count / total) * 100) : 0}%`, background: color }} /></div>
          <strong>{count}</strong>
        </div>
      ))}
    </div>
  );
}

const yearBars = (rows: { name?: string; date?: string | null }[], year: number): Bar[] =>
  salesContribution(rows, year).map((d) => ({ label: d.label, count: d.total, color: "var(--blue-600)" }));
const sum = (bars: Bar[]) => bars.reduce((n, b) => n + b.count, 0);

export function LeaderDashboard() {
  const requests = useRequestRows("request");
  const usulan = useRequestRows("usulan");
  const [kind, setKind] = useState<Kind>("request");
  // Waktu dasar deadline; dibekukan saat dashboard dibuka.
  const [nowMs] = useState(() => Date.now());

  const year = new Date(nowMs).getFullYear();
  const data = useMemo(() => {
    const reqSummary = summarizeByStatus(requests.rows);
    const usuSummary = summarizeByStatus(usulan.rows);
    const review = (rows: RequestRow[]) => rows.filter(isOpen).sort((a, b) => dueMs(a) - dueMs(b));
    return {
      reqSummary,
      usuSummary,
      // Hanya request form quotation; SPH Mandiri tidak ikut dihitung.
      overdue: overdueCount(requests.rows, nowMs),
      done: reqSummary.Done,
      cancelled: reqSummary.Cancel,
      sales: {
        request: salesContribution(requests.rows.map((r) => ({ name: r.requestor, date: r.tanggalSubmit })), year),
        usulan: salesContribution(usulan.rows.map((r) => ({ name: r.requestor, date: r.tanggalSubmit ?? String(r.usulanSales?.createdAt ?? "") })), year),
      },
      statusBars: SUMMARY_STATUSES.map((status) => ({ label: status, count: reqSummary[status], color: BAR_TONE[status] })),
      customerBars: yearBars(requests.rows.map((r) => ({ name: r.pemohon, date: r.tanggalSubmit })), year),
      // Tanpa ", Provinsi X" supaya penulisan lama dan baru terhitung satu lokasi.
      lokasiBars: yearBars(requests.rows.map((r) => ({ name: r.lokasi?.split(",")[0], date: r.tanggalSubmit })), year),
      review: { request: review(requests.rows), usulan: review(usulan.rows) },
      pending: { request: pendingApproval(reqSummary), usulan: pendingApproval(usuSummary) },
    };
  }, [requests.rows, usulan.rows, nowMs, year]);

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
          <Figure label="Lewat deadline" value={data.overdue} note="masih berjalan" alert />
          <Figure label="Selesai" value={data.done} note={`${data.cancelled} dibatalkan`} />
        </div>
      </Panel>

      <SphChart
        salesPies={[
          { title: "Kontribusi Sales · Quotation", data: data.sales.request },
          { title: "Kontribusi Sales · SPH Mandiri", data: data.sales.usulan },
        ]}
      />

      <div className="content-grid six">
        <Panel
          title="Perlu Ditinjau"
          actions={
            <ViewSwitch label="Jenis pengajuan" value={kind} onChange={setKind} options={KIND_OPTIONS.map((o) => ({ ...o, label: `${o.label} (${data.pending[o.value]})` }))} />
          }
        >
          <DataTable
            rows={rows}
            rowKey={(r) => r.requestId}
            rowHref={(r) => `${active.detailBase}/${encodeURIComponent(r.requestId)}`}
            empty={active.empty}
            head={["Request", "Sales", "Customer", "Barang", "Deadline", "Status"]}
            row={(r) => {
              const late = isPastDeadline(r.deadlineUsulan, nowMs);
              return [
                <span key="id" className="mono">{r.requestId}</span>,
                <ClipText key="rq">{r.requestor}</ClipText>,
                <ClipText key="pm">{r.pemohon}</ClipText>,
                r.items?.length ?? r.usulanSales?.items.length ?? 0,
                <span key="due" className={late ? "due late" : "due"}>{r.deadlineUsulan ? `${late ? "Lewat " : ""}${fmtDate(r.deadlineUsulan)}` : "Tanpa deadline"}</span>,
                <RequestStatusPill key="st" status={r.statusUsulan} />,
              ];
            }}
          />
          <div className="panel-foot">
            <Link className="text-button" href={active.listHref}>Lihat semua {active.label.toLowerCase()}</Link>
          </div>
        </Panel>

        <Panel title="Statistik Request">
          <div className="panel-body status-stack">
            <StatusBars title="Status Request" total={data.reqSummary.total} bars={data.statusBars} />
            <StatusBars wide title={`Lokasi Teratas ${year}`} total={sum(data.lokasiBars)} bars={data.lokasiBars} />
            <StatusBars wide title={`Customer Teratas ${year}`} total={sum(data.customerBars)} bars={data.customerBars} />
          </div>
        </Panel>
      </div>
    </LoadState>
  );
}
