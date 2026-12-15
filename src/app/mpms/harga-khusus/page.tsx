"use client";

import { DataTable } from "@/components/ui/data-table";
import { Panel } from "@/components/ui/panel";
import { ToneBadge } from "@/components/ui/tone-badge";
import { fmtDateTime } from "@/lib/format-date";
import { formatRupiah } from "@/lib/format-rupiah";
import { REQUEST_LABELS } from "@/lib/procurement";

import { REQUEST_TONES } from "../shared";
import { ProjectLink, WorkspaceState } from "../ui";

export default function HargaKhususPage() {
  return (
    <WorkspaceState>
      {({ data }) => {
        const rows = data
          .flatMap((p) => p.requests.map((r) => ({ ...r, project: p, item: p.items.find((i) => i.itemId === r.itemId) })))
          .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
        return (
          <Panel kicker="Komersial" title="Pengajuan Harga Khusus">
            <p className="section-note">Harga khusus ke supplier. Diajukan dari halaman proyek dan disetujui Leader.</p>
            <DataTable
              rows={rows}
              rowKey={(r) => r.requestId}
              empty="Belum ada pengajuan harga khusus."
              head={["Proyek", "Barang", "Deal Price", "Diminta", "Alasan", "Diajukan", "Status"]}
              row={(r) => [
                <ProjectLink key="p" id={r.project._id} code={r.project.code} tab="deal" />,
                r.item?.nama ?? "-",
                formatRupiah(r.item?.supplierDealPrice),
                formatRupiah(r.hargaDiminta),
                r.alasan,
                <span key="d">{fmtDateTime(r.createdAt)}<span className="cell-note">{r.createdBy}</span></span>,
                <ToneBadge key="s" tone={REQUEST_TONES[r.status]}>{REQUEST_LABELS[r.status]}</ToneBadge>,
              ]}
            />
          </Panel>
        );
      }}
    </WorkspaceState>
  );
}
