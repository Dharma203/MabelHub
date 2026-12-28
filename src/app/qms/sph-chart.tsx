"use client";

import { useState, type ReactNode } from "react";

import { BarChart } from "@/components/ui/bar-chart";
import { Panel, EmptyRow } from "@/components/ui/panel";
import { PieChart } from "@/components/ui/pie-chart";
import { klpdThisYear, sphPerMonth } from "@/lib/qms-portal";

import { LoadState, useProposalRows, useRequestRows } from "./qms-portal-ui";

/** Total SPH per bulan (request RILIS SPH + SPH Mandiri) dan statistik KLPD tahun berjalan. */
export function SphChart({ salesPies, leadPanel }: { salesPies?: { title: string; data: { label: string; total: number }[] }[]; leadPanel?: ReactNode }) {
  const requests = useRequestRows("request");
  const proposals = useProposalRows();
  const [now] = useState(() => new Date());
  // Bulan tanpa SPH tidak digambar.
  const data = sphPerMonth(
    [
      // Request lama belum menyimpan sphReleasedAt.
      ...requests.rows.filter((r) => r.statusAkhir === "RILIS SPH").map((r) => r.sphReleasedAt ?? r.updatedAt),
      ...proposals.rows.map((r) => String(r.proposal.createdAt ?? "")),
    ],
    now,
  );
  const klpd = klpdThisYear(requests.rows, now);
  const state = {
    rows: [],
    loading: requests.loading || proposals.loading,
    error: requests.error || proposals.error,
    reload: () => {
      requests.reload();
      proposals.reload();
    },
  };
  const barPanel = (
    <Panel kicker={`Tahun ${now.getFullYear()}`} title="Total SPH per Bulan">
      <div className="panel-body">
        <BarChart data={data} label="Total SPH per bulan" />
      </div>
    </Panel>
  );
  const klpdPanel = (
    <Panel kicker={`Tahun ${now.getFullYear()}`} title="Statistik KLPD">
      <div className="panel-body">
        {klpd.length ? <PieChart data={klpd} label="Jumlah request per KLPD tahun ini" /> : <EmptyRow text="Belum ada request tahun ini." />}
      </div>
    </Panel>
  );
  return (
    <LoadState state={state}>
      {leadPanel ? (
        <div className="pie-row">
          {klpdPanel}
          {leadPanel}
          {barPanel}
        </div>
      ) : (
        <div className={salesPies ? "chart-stack" : "chart-row"}>
          {barPanel}
          <div className={salesPies ? "pie-row" : "contents"}>
            {klpdPanel}
            {salesPies?.map((p) => (
              <Panel key={p.title} kicker={`Tahun ${now.getFullYear()}`} title={p.title}>
                <div className="panel-body">
                  {p.data.length ? <PieChart data={p.data} label={p.title} /> : <EmptyRow text="Belum ada data tahun ini." />}
                </div>
              </Panel>
            ))}
          </div>
        </div>
      )}
    </LoadState>
  );
}
