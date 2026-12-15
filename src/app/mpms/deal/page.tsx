"use client";

import { Panel } from "@/components/ui/panel";
import { formatRupiah } from "@/lib/format-rupiah";

import { ProjectTable, StatusBadge, WorkspaceState } from "../ui";

export default function DealPage() {
  return (
    <WorkspaceState>
      {({ data }) => (
        <Panel kicker="Komersial" title="Deal & Negosiasi">
          <ProjectTable
            rows={data}
            tab="deal"
            empty="Belum ada proyek. Proses SPH dari menu SPH Released."
            head={["Barang", "Harga SPH", "Deal Price", "Status"]}
            cells={(p) => [
              p.items.length,
              formatRupiah(p.costing.totalSph),
              formatRupiah(p.items.reduce((sum, i) => sum + i.qty * (i.supplierDealPrice ?? 0), 0) || null),
              <StatusBadge key="s" status={p.status} />,
            ]}
          />
        </Panel>
      )}
    </WorkspaceState>
  );
}
