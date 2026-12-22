"use client";

import Link from "next/link";
import { useMemo, useState } from "react";

import { useSession } from "@/components/session/SessionProvider";
import { portalOf } from "@/lib/qms-access";

import { LeaderDashboard } from "./qms-leader-dashboard";
import { LoadState, RequestStatusPill, StatusTiles, useRequestRows } from "./qms-portal-ui";
import { PieChart } from "@/components/ui/pie-chart";
import { EmptyRow, Panel } from "@/components/ui/panel";
import { fmtDate } from "@/lib/format-date";
import { summarizeByStatus, upcomingDeadlines } from "@/lib/qms-portal";
import { SpecialistDashboard } from "./qms-specialist-dashboard";
import { SphChart } from "./sph-chart";

const PIE_COLORS = { Masuk: "#f59e0b", Drafting: "#6366f1", Hold: "#94a3b8", Done: "#16a34a", Cancel: "#dc2626" } as const;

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
        <div className="content-grid">
          <Panel kicker="Terbaru" title="Request Saya" actions={<Link className="text-button" href="/qms/sales/eproc">Lihat semua</Link>}>
            {latest.length === 0 ? (
              <EmptyRow text="Belum ada data." />
            ) : (
              <div className="table-wrap" tabIndex={0}>
                <table style={{ minWidth: 0 }}>
                  <thead><tr>{["Request", "Pemohon", "Lokasi", "Status"].map((h) => <th key={h}>{h}</th>)}</tr></thead>
                  <tbody>
                    {latest.map((r) => (
                      <tr key={r.requestId}>
                        <td><Link className="mono" href={href(r.requestId)}>{r.requestId}</Link></td>
                        <td>{r.pemohon || r.requestor || "-"}</td>
                        <td>{r.lokasi || "-"}</td>
                        <td><RequestStatusPill status={r.statusUsulan} /></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Panel>
          <Panel kicker="Ringkasan" title="Status Request">
            <PieChart
              label="Jumlah request per status"
              data={(Object.keys(PIE_COLORS) as (keyof typeof PIE_COLORS)[]).map((k) => ({ label: k, value: summary[k], color: PIE_COLORS[k] }))}
            />
          </Panel>
        </div>
        <Panel kicker="Perlu perhatian" title="Upcoming Deadline" actions={<Link className="text-button" href="/qms/sales/eproc">Lihat semua</Link>}>
          {upcoming.length === 0 ? (
            <EmptyRow text="Tidak ada request yang menunggu deadline." />
          ) : (
            upcoming.map((r) => {
              const late = new Date(r.deadlineUsulan ?? "").getTime() < now;
              return (
                <div className="list-row" key={r.requestId}>
                  <span className="list-dot" />
                  <div>
                    <Link href={href(r.requestId)}><strong>{r.requestId}</strong></Link>
                    <p>{r.pemohon || r.requestor || "-"} · {r.lokasi || "-"}</p>
                  </div>
                  <span className={late ? "deadline-late" : undefined}>{late ? "Terlambat · " : ""}{fmtDate(r.deadlineUsulan)}</span>
                </div>
              );
            })
          )}
        </Panel>
      </LoadState>
      <SphChart />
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
