"use client";

import Link from "next/link";

import { EmptyRow, Panel } from "@/components/ui/panel";
import { StatGrid } from "@/components/ui/stat-grid";
import { fmtDate } from "@/lib/format-date";
import { formatRupiah } from "@/lib/format-rupiah";
import { activePr, isLowMargin } from "@/lib/procurement";
import { contractStats } from "@/lib/procurement-stats";

import { ContractStats } from "./contract-stats";
import { projectHref } from "./shared";
import { Margin, StatusBadge, WorkspaceState } from "./ui";

const LIMIT = 6;

// Path 24x24 untuk StatGrid (diisi warna, bukan garis).
const ICONS = {
  uang: "M2 6h20v12H2V6Zm10 3a3 3 0 1 0 0 6 3 3 0 0 0 0-6Z",
  kontrak: "M4 2h10l6 6v14H4V2Zm5 12-1.5 1.5L11 19l6-6-1.5-1.5L11 16l-2-2Z",
  instansi: "M12 2 2 7v2h20V7L12 2ZM4 11h3v7H4v-7Zm6.5 0h3v7h-3v-7ZM17 11h3v7h-3v-7ZM2 20h20v2H2v-2Z",
  inbox: "M4 3h16l2 11v7H2v-7L4 3Zm1.7 2-1.6 9H9a3 3 0 0 0 6 0h4.9l-1.6-9H5.7Z",
  negosiasi: "M2 3h14v10H7l-5 4V3Zm16 5h4v13l-4-3H9v-3h9V8Z",
  menunggu: "M6 2h12v2h-1v3l-4 5 4 5v3h1v2H6v-2h1v-3l4-5-4-5V4H6V2Z",
  disetujui: "M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20Zm-1.2 14.2-4-4 1.4-1.4 2.6 2.6 5.4-5.4 1.4 1.4-6.8 6.8Z",
  turun: "m16 18 2.3-2.3-4.9-4.9-4 4L2 7.4 3.4 6l6 6 4-4 6.3 6.3L22 12v6h-6Z",
};

export default function MpmsDashboardPage() {
  return (
    <WorkspaceState>
      {({ data, sph, config, marketing }) => {
        const released = sph.filter((s) => s.released);
        const unprocessed = released.filter((s) => !s.procurementId);
        const negotiating = data.filter((d) => d.status === "BELUM" || d.status === "NEGOSIASI");
        const prWaiting = data.filter((d) => activePr(d)?.status === "MENUNGGU_PERSETUJUAN").length;
        const prApproved = data.filter((d) => activePr(d)?.status === "DISETUJUI").length;
        const stats = contractStats(data, sph, marketing);
        const { total } = stats;
        const low = data.filter((d) => d.status !== "BATAL" && isLowMargin(d.costing.marginPct, config.minMarginPct));
        return (
          <>
            <StatGrid
              label="Ringkasan Procurement"
              items={[
                { label: "Total pengadaan", icon: ICONS.uang, value: formatRupiah(total.pengadaan), hint: "Nilai seluruh kontrak", tone: "navy" },
                { label: "Total kontrak", icon: ICONS.kontrak, value: total.kontrak, hint: total.kontrak ? `Rata-rata ${formatRupiah(Math.round(total.pengadaan / total.kontrak))}` : "Belum ada kontrak", tone: "indigo" },
                { label: "Total instansi", icon: ICONS.instansi, value: total.instansi, hint: `Dari ${total.bendera} bendera`, tone: "violet" },
                {
                  label: "Margin di bawah batas", icon: ICONS.turun,
                  value: config.minMarginPct === null ? "-" : low.length,
                  hint: config.minMarginPct === null ? "Batas belum diatur" : `Batas ${config.minMarginPct}%`,
                  tone: "red",
                },
                { label: "SPH belum diproses", icon: ICONS.inbox, value: unprocessed.length, hint: `dari ${released.length} SPH Released`, tone: "amber" },
                { label: "Dalam negosiasi", icon: ICONS.negosiasi, value: negotiating.length, hint: "Belum Deal", tone: "slate" },
                { label: "PR menunggu", icon: ICONS.menunggu, value: prWaiting, hint: "Menunggu Leader", tone: "navy" },
                { label: "PR disetujui", icon: ICONS.disetujui, value: prApproved, hint: "Siap ke Purchasing", tone: "green" },
              ]}
            />
            <ContractStats stats={stats} />
            <div className="content-grid six">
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
                        <p>{d.judul}</p>
                      </div>
                      <StatusBadge status={d.status} />
                    </div>
                  ))
                )}
              </Panel>
            </div>
            {low.length > 0 && (
              <div className="content-grid" style={{ gridTemplateColumns: "minmax(0,1fr)" }}>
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
              </div>
            )}
          </>
        );
      }}
    </WorkspaceState>
  );
}
