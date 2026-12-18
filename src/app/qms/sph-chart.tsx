"use client";

import { useState } from "react";

import { BarChart } from "@/components/ui/bar-chart";
import { Panel } from "@/components/ui/panel";
import { sphPerMonth } from "@/lib/qms-portal";

import { LoadState, useProposalRows, useRequestRows } from "./qms-portal-ui";

/** Total SPH per bulan: request berstatus RILIS SPH ditambah SPH Mandiri. */
export function SphChart() {
  const requests = useRequestRows("request");
  const proposals = useProposalRows();
  const [now] = useState(() => new Date());
  const data = sphPerMonth(
    [
      // Request lama belum menyimpan sphReleasedAt.
      ...requests.rows.filter((r) => r.statusAkhir === "RILIS SPH").map((r) => r.sphReleasedAt ?? r.updatedAt),
      ...proposals.rows.map((r) => String(r.proposal.createdAt ?? "")),
    ],
    now,
  );
  const state = {
    rows: [],
    loading: requests.loading || proposals.loading,
    error: requests.error || proposals.error,
    reload: () => {
      requests.reload();
      proposals.reload();
    },
  };
  return (
    <Panel kicker="12 bulan terakhir" title="Total SPH per Bulan">
      <div className="panel-body">
        <LoadState state={state}>
          <BarChart data={data} label="Total SPH per bulan" />
        </LoadState>
      </div>
    </Panel>
  );
}
