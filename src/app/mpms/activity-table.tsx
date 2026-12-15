"use client";

import { DataTable } from "@/components/ui/data-table";
import { fmtDateTime } from "@/lib/format-date";
import { formatRupiah } from "@/lib/format-rupiah";
import { HISTORY_LABELS } from "@/lib/procurement";

import type { Activity } from "./shared";
import { ProjectLink } from "./ui";

const value = (v: number | string | null) => (typeof v === "string" ? v : formatRupiah(v));

export function ActivityTable({ rows }: { rows: Activity[] }) {
  return (
    <DataTable
      rows={rows}
      rowKey={(h) => `${h.procurementId}-${h.at}-${h.kind}-${h.itemName}`}
      empty="Belum ada aktivitas."
      head={["Waktu", "Proyek", "Barang", "Perubahan", "Dari", "Menjadi", "Oleh"]}
      row={(h) => [
        fmtDateTime(h.at),
        <ProjectLink key="p" id={h.procurementId} code={h.code} />,
        h.itemName,
        <span key="k">
          {HISTORY_LABELS[h.kind]}
          {h.note ? <span className="cell-note">{h.note}</span> : null}
        </span>,
        value(h.from),
        value(h.to),
        h.by,
      ]}
    />
  );
}
