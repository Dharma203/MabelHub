"use client";

import Link from "next/link";

import { EmptyRow, Panel } from "@/components/ui/panel";
import { StatGrid } from "@/components/ui/stat-grid";
import { fmtDate } from "@/lib/format-date";
import { activePr, isLowMargin } from "@/lib/procurement";

import { projectHref } from "./shared";
import { Margin, StatusBadge, WorkspaceState } from "./ui";

const LIMIT = 6;

export default function MpmsDashboardPage() {
  return (
    <WorkspaceState>
      {({ data, sph, config }) => {
        const released = sph.filter((s) => s.released);
        const unprocessed = released.filter((s) => !s.procurementId);
        const negotiating = data.filter((d) => d.status === "BELUM" || d.status === "NEGOSIASI");
        const special = data.flatMap((d) => d.requests).filter((r) => r.status === "PENDING").length;
        const prWaiting = data.filter((d) => activePr(d)?.status === "MENUNGGU_PERSETUJUAN").length;
        const prApproved = data.filter((d) => activePr(d)?.status === "DISETUJUI").length;
        const low = data.filter((d) => d.status !== "BATAL" && isLowMargin(d.costing.marginPct, config.minMarginPct));
        return (
          <>
            <StatGrid
              label="Ringkasan Procurement"
              items={[
                { label: "SPH belum diproses", value: unprocessed.length, hint: `dari ${released.length} SPH Released`, tone: "amber" },
                { label: "Dalam negosiasi", value: negotiating.length, hint: "Belum Deal", tone: "indigo" },
                { label: "Harga khusus", value: special, hint: "Menunggu Leader", tone: "slate" },
                { label: "PR menunggu", value: prWaiting, hint: "Menunggu Leader", tone: "navy" },
                { label: "PR disetujui", value: prApproved, hint: "Siap ke Purchasing", tone: "green" },
                {
                  label: "Margin di bawah batas",
                  value: config.minMarginPct === null ? "-" : low.length,
                  hint: config.minMarginPct === null ? "Batas belum diatur" : `Batas ${config.minMarginPct}%`,
                  tone: "red",
                },
              ]}
            />
            <div className="content-grid">
              <Panel kicker="Inbox" title="SPH Belum Diproses" actions={<Link className="text-button" href="/mpms/sph">Lihat semua</Link>}>
                {unprocessed.length === 0 ? (
                  <EmptyRow text="Tidak ada SPH yang menunggu." />
                ) : (
                  unprocessed.slice(0, LIMIT).map((s) => (
                    <div className="list-row" key={s.number}>
                      <span className="list-dot" />
                      <div>
                        <strong>{s.number}</strong>
                        <p>{s.instansi}</p>
                      </div>
                      <time>{fmtDate(s.issuedAt)}</time>
                    </div>
                  ))
                )}
              </Panel>
              <Panel kicker="Negosiasi" title="Deal Berjalan" actions={<Link className="text-button" href="/mpms/deal">Lihat semua</Link>}>
                {negotiating.length === 0 ? (
                  <EmptyRow text="Tidak ada deal yang berjalan." />
                ) : (
                  negotiating.slice(0, LIMIT).map((d) => (
                    <div className="list-row" key={d._id}>
                      <span className="list-dot" />
                      <div>
                        <Link href={projectHref(d._id, "deal")}><strong>{d.code}</strong></Link>
                        <p>{d.instansi || d.sphNumber || "-"}</p>
                      </div>
                      <StatusBadge status={d.status} />
                    </div>
                  ))
                )}
              </Panel>
            </div>
            {low.length > 0 && (
              <Panel kicker="Peringatan" title="Margin di Bawah Batas">
                {low.slice(0, LIMIT).map((d) => (
                  <div className="list-row" key={d._id}>
                    <span className="list-dot" />
                    <div>
                      <Link href={projectHref(d._id, "costing")}><strong>{d.code}</strong></Link>
                      <p>{d.instansi || "-"}</p>
                    </div>
                    <Margin pct={d.costing.marginPct} min={config.minMarginPct} />
                  </div>
                ))}
              </Panel>
            )}
          </>
        );
      }}
    </WorkspaceState>
  );
}
