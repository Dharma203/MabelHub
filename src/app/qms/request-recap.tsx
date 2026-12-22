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
      <table className="recap-table" style={{ marginTop: 12 }}>
        <thead>
          <tr>{["Kategori", "Sub Kategori", "Merk", "Qty", "Spesifikasi", "Pagu", "Status"].map((h) => <th key={h}>{h}</th>)}</tr>
        </thead>
        <tbody>
          {(row.items ?? []).map((item, i) => (
            <tr key={item.id ?? i}>
              <td>{item.kategori ? categoryLabel(item.kategori) : "-"}</td>
              <td>{item.subKategori || "-"}</td>
              <td>{item.merek || "-"}</td>
              <td>{item.qty ?? "-"}</td>
              <td style={{ whiteSpace: "pre-wrap" }}>{item.spesifikasi || "-"}</td>
              <td>{item.paguPerItem ? formatRupiah(Number(item.paguPerItem)) : "-"}</td>
              <td>{item.statusBarangAdmin || "-"}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
