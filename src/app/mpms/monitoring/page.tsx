"use client";

import { Panel } from "@/components/ui/panel";
import { PR_LABELS, activePr } from "@/lib/procurement";

import { ProjectTable, WorkspaceState } from "../ui";

export default function MonitoringPage() {
  return (
    <WorkspaceState>
      {({ data }) => (
        <Panel kicker="Read-only" title="Monitoring Proyek">
          <p className="section-note">Status Purchasing dan pengiriman akan tampil setelah modul Purchasing tersedia.</p>
          <ProjectTable
            rows={data.filter((d) => activePr(d))}
            tab="pr"
            empty="Belum ada proyek dengan PR."
            head={["Nomor PR", "Status PR", "Status Purchasing", "Pengiriman"]}
            cells={(p) => {
              const pr = activePr(p)!;
              return [pr.prNumber, PR_LABELS[pr.status], "Belum tersedia", "Belum tersedia"];
            }}
          />
        </Panel>
      )}
    </WorkspaceState>
  );
}
