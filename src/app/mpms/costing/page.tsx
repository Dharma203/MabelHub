"use client";

import { Panel } from "@/components/ui/panel";
import { formatRupiah } from "@/lib/format-rupiah";

import { Margin, ProjectTable, WorkspaceState } from "../ui";

export default function CostingPage() {
  return (
    <WorkspaceState>
      {({ data, config }) => (
        <Panel kicker="Komersial" title="Project Costing & Margin">
          <ProjectTable
            rows={data.filter((d) => d.status !== "BATAL")}
            tab="costing"
            empty="Belum ada proyek."
            head={["Nilai jual", "Deal Price", "Biaya lain", "Margin", "Margin %", "Belum lengkap"]}
            cells={(p) => [
              formatRupiah(p.costing.totalJual),
              formatRupiah(p.costing.totalDeal),
              formatRupiah(p.costing.biayaLain),
              // Tanpa satu pun barang lengkap, margin belum bermakna.
              p.costing.belumLengkap === p.items.length ? (
                "-"
              ) : (
                <span key="m" className={p.costing.margin < 0 ? "negative" : undefined}>{formatRupiah(p.costing.margin)}</span>
              ),
              <Margin key="p" pct={p.costing.marginPct} min={config.minMarginPct} />,
              p.costing.belumLengkap,
            ]}
          />
        </Panel>
      )}
    </WorkspaceState>
  );
}
