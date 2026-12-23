"use client";

import Link from "next/link";
import { useMemo, useState } from "react";

import { useSession } from "@/components/session/SessionProvider";
import { ClipText } from "@/components/ui/clip-text";
import { portalOf } from "@/lib/qms-access";

import { LeaderDashboard } from "./qms-leader-dashboard";
import { LoadState, RequestStatusPill, StatusTiles, useRequestRows } from "./qms-portal-ui";
import { PieChart } from "@/components/ui/pie-chart";
import { EmptyRow, Panel } from "@/components/ui/panel";
import { fmtDate } from "@/lib/format-date";
import { summarizeByStatus, upcomingDeadlines } from "@/lib/qms-portal";
import { SpecialistDashboard } from "./qms-specialist-dashboard";
import { SphChart } from "./sph-chart";

const STATUSES = ["Masuk", "Drafting", "Hold", "Done", "Cancel"] as const;

function SalesDashboard() {
  const state = useRequestRows("request");
  const [now] = useState(() => Date.now());
  const summary = useMemo(() => summarizeByStatus(state.rows), [state.rows]);
  const latest = state.rows.slice(0, 6);
  const upcoming = useMemo(() => upcomingDeadlines(state.rows), [state.rows]);
  const href = (id: string) => `/qms/sales/eproc/${encodeURIComponent(id)}`;

  return (
    <>
      <LoadState state={state}>
        <StatusTiles summary={summary} label="Form Quotation" />
        <SphChart
          leadPanel={(
            <Panel kicker="Ringkasan" title="Status Request">
              <div className="panel-body">
                {summary.total === 0 ? (
                  <EmptyRow text="Belum ada data." />
                ) : (
                  <PieChart label="Jumlah request per status" data={STATUSES.filter((k) => summary[k] > 0).map((k) => ({ label: k, total: summary[k] }))} />
                )}
              </div>
            </Panel>
          )}
        />
        <div className="content-grid six">
          <Panel kicker="Terbaru" title="Request Saya" actions={<Link className="text-button" href="/qms/sales/eproc">Lihat semua</Link>}>
            {latest.length === 0 ? (
              <EmptyRow text="Belum ada data." />
            ) : (
              <div className="table-wrap" tabIndex={0}>
                <table className="stack" style={{ minWidth: 0 }}>
                  <thead><tr>{["Request", "Pemohon", "Lokasi", "Status"].map((h) => <th key={h}>{h}</th>)}</tr></thead>
                  <tbody>
                    {latest.map((r) => (
                      <tr key={r.requestId}>
                        <td data-label="Request" data-primary=""><Link className="mono" href={href(r.requestId)}>{r.requestId}</Link></td>
                        <td data-label="Pemohon"><ClipText>{r.pemohon || r.requestor}</ClipText></td>
                        <td data-label="Lokasi"><ClipText>{r.lokasi}</ClipText></td>
                        <td data-label="Status"><RequestStatusPill status={r.statusUsulan} /></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Panel>
          <Panel kicker="Perlu perhatian" title="Upcoming Deadline" actions={<Link className="text-button" href="/qms/sales/eproc">Lihat semua</Link>}>
            {upcoming.length === 0 ? (
              <EmptyRow text="Tidak ada request yang menunggu deadline." />
            ) : (
              upcoming.map((r) => {
                const late = new Date(r.deadlineUsulan ?? "").getTime() < now;
                return (
                  <div className="list-row" key={r.requestId}>
                    <span className="list-dot" />
                    <div className="deadline-info">
                      <Link href={href(r.requestId)}><strong>{r.requestId}</strong></Link>
                      <p>{r.pemohon || r.requestor || "-"} · {r.lokasi || "-"}</p>
                    </div>
                    <div className="deadline-meta">
                      <time className={late ? "deadline-late" : undefined}>{fmtDate(r.deadlineUsulan)}</time>
                      {late ? <span className="deadline-badge">Terlambat</span> : null}
                    </div>
                  </div>
                );
              })
            )}
          </Panel>
        </div>
      </LoadState>
    </>
  );
}

export default function QmsDashboardPage() {
  const { user } = useSession();
  switch (portalOf(user?.role)) {
    case "sales":
      return <SalesDashboard />;
    case "leader":
      return <LeaderDashboard />;
    default:
      return <SpecialistDashboard />;
  }
}
