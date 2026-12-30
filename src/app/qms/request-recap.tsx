"use client";

import { computeFeeMargin, type CostItem } from "@/lib/fee-margin";
import { fmtDate } from "@/lib/format-date";
import { formatRupiah } from "@/lib/format-rupiah";
import { categoryLabel } from "@/lib/roles";

import type { RequestRow } from "./qms-portal-ui";

/** Lebar kolom (%) agar Spesifikasi yang panjang tidak mendesak header lain. */
const COLUMNS = [["Kategori", 14], ["Sub Kategori", 15], ["Merk", 15], ["Qty", 7], ["Spesifikasi", 24], ["Pagu", 14], ["Status", 11]] as const;

/** Rekap satu Form Quotation, tampil di bawah barisnya tanpa membuka form. */
export function RequestRecap({ row }: { row: RequestRow }) {
  const { feeDinas, feeSales } = computeFeeMargin((row.items ?? []) as CostItem[]);
  const info = [
    ["KLPD", row.klpd],
    ["Segmen / Satuan Kerja", row.segmen],
    ["Bendera", row.bendera],
    ["Deadline", row.deadlineUsulan ? fmtDate(row.deadlineUsulan) : ""],
    ["Status Akhir", row.statusAkhir],
    ["Catatan", row.catatan],
    ["Insentif 1", feeDinas ? formatRupiah(feeDinas) : ""],
    ["Insentif 2", feeSales ? formatRupiah(feeSales) : ""],
  ] as const;
  return (
    <div style={{ whiteSpace: "normal" }}>
      <dl className="kv-grid" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(140px, 1fr))" }}>
        {info.map(([label, value]) => (
          <div className="kv" key={label}><dt>{label}</dt><dd>{value || "-"}</dd></div>
        ))}
      </dl>
      <table className="recap-table stack" style={{ marginTop: 12 }}>
        <thead>
          <tr>{COLUMNS.map(([h, width]) => <th key={h} style={{ width: `${width}%`, whiteSpace: "nowrap" }}>{h}</th>)}</tr>
        </thead>
        <tbody>
          {(row.items ?? []).map((item, i) => (
            <tr key={item.id ?? i}>
              <td data-label="Kategori">{item.kategori ? categoryLabel(item.kategori) : "-"}</td>
              <td data-label="Sub Kategori">{item.subKategori || "-"}</td>
              <td data-label="Merk" data-primary="">{item.merek || "-"}</td>
              <td data-label="Qty">{item.qty ?? "-"}</td>
              <td data-label="Spesifikasi" style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>{item.spesifikasi || "-"}</td>
              <td data-label="Pagu">{item.paguPerItem ? formatRupiah(Number(item.paguPerItem)) : "-"}</td>
              <td data-label="Status">{item.statusBarangAdmin || "-"}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
