"use client";

import { fmtDate } from "@/lib/format-date";
import { formatRupiah } from "@/lib/format-rupiah";
import { categoryLabel } from "@/lib/roles";

import type { RequestRow } from "./qms-portal-ui";

/** Rekap satu Form Quotation, tampil di bawah barisnya tanpa membuka form. */
export function RequestRecap({ row }: { row: RequestRow }) {
  const info = [
    ["KLPD", row.klpd],
    ["Segmen / Satuan Kerja", row.segmen],
    ["Bendera", row.bendera],
    ["Deadline", row.deadlineUsulan ? fmtDate(row.deadlineUsulan) : ""],
    ["Status Akhir", row.statusAkhir],
    ["Catatan", row.catatan],
  ] as const;
  return (
    <div style={{ whiteSpace: "normal" }}>
      <dl className="kv-grid">
        {info.map(([label, value]) => (
          <div className="kv" key={label}><dt>{label}</dt><dd>{value || "-"}</dd></div>
        ))}
      </dl>
      <table className="recap-table stack" style={{ marginTop: 12 }}>
        <thead>
          <tr>{["Kategori", "Sub Kategori", "Merk", "Qty", "Spesifikasi", "Pagu", "Status"].map((h) => <th key={h}>{h}</th>)}</tr>
        </thead>
        <tbody>
          {(row.items ?? []).map((item, i) => (
            <tr key={item.id ?? i}>
              <td data-label="Kategori">{item.kategori ? categoryLabel(item.kategori) : "-"}</td>
              <td data-label="Sub Kategori">{item.subKategori || "-"}</td>
              <td data-label="Merk" data-primary="">{item.merek || "-"}</td>
              <td data-label="Qty">{item.qty ?? "-"}</td>
              <td data-label="Spesifikasi" style={{ whiteSpace: "pre-wrap" }}>{item.spesifikasi || "-"}</td>
              <td data-label="Pagu">{item.paguPerItem ? formatRupiah(Number(item.paguPerItem)) : "-"}</td>
              <td data-label="Status">{item.statusBarangAdmin || "-"}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
