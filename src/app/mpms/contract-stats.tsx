"use client";

import { useState } from "react";

import { DataTable } from "@/components/ui/data-table";
import { GroupedBarChart, type GroupedSeries } from "@/components/ui/grouped-bar-chart";
import { EmptyRow, Panel } from "@/components/ui/panel";
import { PieChart } from "@/components/ui/pie-chart";
import { ViewSwitch } from "@/components/ui/view-switch";
import { formatRupiah } from "@/lib/format-rupiah";
import { shareOf, type contractStats, type StatRow } from "@/lib/procurement-stats";
import { QUOTATION_COMPANIES } from "@/lib/quotation";

const byValue = <T extends { pengadaan: number; name: string }>(rows: T[]) =>
  [...rows].sort((a, b) => b.pengadaan - a.pengadaan || a.name.localeCompare(b.name, "id"));

const VIEWS = [
  { value: "table", label: "Table" },
  { value: "bar", label: "Bar Chart" },
  { value: "pie", label: "Pie Chart" },
] as const;

const SERIES: GroupedSeries[] = [
  { key: "bendera", label: "Bendera", color: "#b45309" },
  { key: "instansi", label: "Instansi", color: "#0f7a55" },
  { key: "kontrak", label: "Kontrak", color: "var(--blue-600)" },
];

/** Satu pie per ukuran; baris bernilai nol tidak punya irisan. */
const PIES = [
  { key: "pengadaan", title: "Nilai Pengadaan", format: formatRupiah },
  { key: "kontrak", title: "Jumlah Kontrak", format: String },
  { key: "instansi", title: "Jumlah Instansi", format: String },
] as const;

/** Panel dengan tiga tampilan untuk data yang sama: batang, pie, atau tabel. */
function StatPanel({
  title,
  nameHead,
  rows,
  total,
}: {
  title: string;
  nameHead: "Marketing" | "Bendera";
  rows: StatRow[];
  /** Dihitung dari semua kontrak: instansi dan bendera unik, bukan jumlah kolom. */
  total: StatRow;
}) {
  const [view, setView] = useState<(typeof VIEWS)[number]["value"]>("table");
  // Jumlah bendera hanya bermakna untuk marketing.
  const showBendera = nameHead === "Marketing";
  const value = (row: StatRow) => <strong>{formatRupiah(row.pengadaan)}</strong>;

  return (
    <Panel title={title} actions={<ViewSwitch label={`Tampilan ${title}`} options={VIEWS} value={view} onChange={setView} />}>
      {rows.length === 0 ? (
        <EmptyRow text="Belum ada proyek Deal atau berkontrak." />
      ) : view === "pie" ? (
        <div className="panel-body pie-set">
          {PIES.map((pie) => {
            const data = rows.filter((row) => row[pie.key] > 0).map((row) => ({ label: row.name, total: row[pie.key] }));
            return (
              <section key={pie.key}>
                <h3>{pie.title}</h3>
                {data.length ? <PieChart data={data} label={`${title}: ${pie.title}`} format={pie.format} /> : <EmptyRow text="Belum ada data." />}
              </section>
            );
          })}
        </div>
      ) : view === "bar" ? (
        <div className="panel-body">
          <GroupedBarChart
            horizontal
            label={title}
            series={showBendera ? SERIES : SERIES.slice(1)}
            data={rows.map((row) => ({
              label: row.name,
              note: `${formatRupiah(row.pengadaan)} (${shareOf(row.pengadaan, total.pengadaan)})`,
              bendera: row.bendera,
              instansi: row.instansi,
              kontrak: row.kontrak,
            }))}
          />
        </div>
      ) : (
        <div className="rank-table">
          <DataTable
            noPager
            rows={rows}
            rowKey={(row) => row.key}
            empty="Belum ada data."
            head={[nameHead, ...(showBendera ? ["Bendera"] : []), "Instansi", "Kontrak", "Nilai", "Porsi"]}
            row={(row) => [
              row.name,
              ...(showBendera ? [row.bendera] : []),
              row.instansi,
              row.kontrak,
              value(row),
              shareOf(row.pengadaan, total.pengadaan),
            ]}
            foot={[
              "Total",
              ...(showBendera ? [total.bendera] : []),
              total.instansi,
              total.kontrak,
              value(total),
              shareOf(total.pengadaan, total.pengadaan),
            ]}
          />
        </div>
      )}
    </Panel>
  );
}

export function ContractStats({ stats }: { stats: ReturnType<typeof contractStats> }) {
  const people = byValue([
    ...stats.marketing,
    ...stats.idle.map((name) => ({ key: `idle:${name}`, name, bendera: 0, instansi: 0, kontrak: 0, pengadaan: 0 })),
  ]);
  const bendera = byValue(stats.bendera.map((row) => ({ ...row, name: QUOTATION_COMPANIES.find((c) => c.key === row.key)?.name ?? "Tanpa bendera" })));

  return (
    <div className="content-grid six">
      <StatPanel title="Kontribusi Per Sales" nameHead="Marketing" rows={people} total={stats.total} />
      <StatPanel title="Kontribusi Per Bendera" nameHead="Bendera" rows={bendera} total={stats.total} />
    </div>
  );
}
