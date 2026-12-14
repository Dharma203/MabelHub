"use client";

import { useMemo, useState } from "react";

import { idr } from "@/lib/qms-tasks";

import { useQms } from "../qms-context";
import { DataTable, PageState, Panel } from "../qms-ui";

/** Referensi harga dari item request e-proc yang sudah ada (pagu, harga tayang, perusahaan/vendor). */
export default function PricesPage() {
  const { tasks } = useQms();
  const [q, setQ] = useState("");

  const rows = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return tasks
      .flatMap((t) => t.items.map((it) => ({ t, it })))
      .filter(({ it }) => Number(it.paguPerItem) > 0 || Number(it.hargaTayang) > 0)
      .filter(({ t, it }) => !needle || [it.merek, it.subKategori, t.requestNumber, it.vendorAdminItem].some((v) => (v ?? "").toLowerCase().includes(needle)));
  }, [tasks, q]);

  return (
    <PageState>
      <Panel
        kicker="Referensi harga"
        title={`Price Database (${rows.length})`}
        actions={<label className="search-box"><input aria-label="Cari harga" placeholder="Cari produk, merek, vendor" value={q} onChange={(e) => setQ(e.target.value)} /></label>}
      >
        <DataTable
          rows={rows}
          rowKey={({ t, it }) => `${t.key}-${it.id}`}
          empty="Belum ada data harga."
          head={["Sub Kategori", "Brand", "Category", "Request", "Perusahaan", "Vendor", "Pagu per Item", "Harga Tayang"]}
          row={({ t, it }) => [
            it.subKategori || "-",
            it.merek || "-",
            t.categoryLabel,
            <span key="r" className="mono">{t.requestNumber}</span>,
            it.perusahaanAdminItem || "-",
            it.vendorAdminItem || "-",
            idr(it.paguPerItem),
            idr(it.hargaTayang),
          ]}
        />
      </Panel>
    </PageState>
  );
}
