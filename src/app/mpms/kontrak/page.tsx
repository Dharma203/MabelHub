"use client";

import { DataTable } from "@/components/ui/data-table";
import { Panel } from "@/components/ui/panel";
import { fmtDate, fmtDateTime } from "@/lib/format-date";
import { formatRupiah } from "@/lib/format-rupiah";

import { ProjectLink, ProjectTable, WorkspaceState } from "../ui";

export default function KontrakPage() {
  return (
    <WorkspaceState>
      {({ data, history }) => (
        <>
          <Panel kicker="Kontrak" title="Proyek Deal & Kontrak">
            <ProjectTable
              rows={data.filter((d) => d.status === "DEAL" || d.kontraks.length > 0 || d.items.some((i) => i.hargaKontrak !== null))}
              tab="kontrak"
              empty="Belum ada proyek Deal atau berkontrak."
              head={["Nomor kontrak", "Tanggal", "Nilai kontrak"]}
              cells={(p) => [
                p.kontraks.length ? p.kontraks.map((k) => <span key={k.kontrakId} className="cell-note">{k.nomor}</span>) : "Belum diisi",
                p.kontraks.length ? p.kontraks.map((k) => <span key={k.kontrakId} className="cell-note">{k.tanggal ? fmtDate(k.tanggal) : "-"}</span>) : "-",
                formatRupiah(p.items.reduce((sum, i) => sum + i.qty * (i.hargaKontrak ?? 0), 0) || null),
              ]}
            />
          </Panel>
          <Panel kicker="Riwayat" title="Perubahan Harga Kontrak">
            <DataTable
              rows={history.filter((h) => h.kind === "HARGA_KONTRAK")}
              rowKey={(h) => `${h.procurementId}-${h.at}-${h.itemName}`}
              empty="Belum ada perubahan harga kontrak."
              head={["Waktu", "Proyek", "Barang", "Dari", "Menjadi", "Alasan", "Oleh"]}
              row={(h) => [
                fmtDateTime(h.at),
                <ProjectLink key="p" id={h.procurementId} code={h.code} tab="kontrak" />,
                h.itemName,
                formatRupiah(h.from),
                formatRupiah(h.to),
                h.note || "-",
                h.by,
              ]}
            />
          </Panel>
        </>
      )}
    </WorkspaceState>
  );
}
