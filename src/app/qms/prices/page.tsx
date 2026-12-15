"use client";

import { useMemo, useState } from "react";

import { idr } from "@/lib/qms-tasks";

import { useQms } from "../qms-context";
import { DataTable } from "@/components/ui/data-table";
import { Panel } from "@/components/ui/panel";
import { SearchBox } from "@/components/ui/search-box";
import { PageState } from "../qms-ui";

/** Referensi harga dari item request e-proc yang sudah ada (harga, perusahaan/vendor). */
export default function PricesPage() {
  const { tasks } = useQms();
  const [q, setQ] = useState("");

  const rows = useMemo(() => {
    // Satu baris per item + vendor: ambil dari request terbaru.
    const latest = new Map<string, { t: (typeof tasks)[number]; it: (typeof tasks)[number]["items"][number]; at: number }>();
    for (const t of tasks) {
      const at = t.requestDate ? new Date(t.requestDate).getTime() || 0 : 0;
      for (const it of t.items) {
        if (!(Number(it.paguPerItem) > 0)) continue;
        const key = [it.merek, it.subKategori, it.spesifikasi, it.vendorAdminItem].map((v) => (v ?? "").trim().toLowerCase()).join("|");
        const cur = latest.get(key);
        if (!cur || at > cur.at) latest.set(key, { t, it, at });
      }
    }
    const needle = q.trim().toLowerCase();
    return [...latest.values()].filter(({ t, it }) => !needle || [it.merek, it.subKategori, t.categoryLabel, it.perusahaanAdminItem, it.vendorAdminItem].some((v) => (v ?? "").toLowerCase().includes(needle)));
  }, [tasks, q]);

  return (
    <PageState>
      <Panel
        kicker="Referensi harga"
        title={`Price Database (${rows.length})`}
        actions={<SearchBox bare value={q} onChange={setQ} label="Cari harga" placeholder="Cari produk, merek, vendor" />}
      >
        <DataTable
          rows={rows}
          rowKey={({ t, it }) => `${t.key}-${it.id}`}
          empty="Belum ada data harga."
          head={["Merek", "Category", "Sub Category", "Perusahaan", "Vendor", "Harga"]}
          row={({ t, it }) => [
            it.merek || "-",
            t.categoryLabel,
            it.subKategori || "-",
            it.perusahaanAdminItem || "-",
            it.vendorAdminItem || "-",
            idr(it.paguPerItem),
          ]}
        />
      </Panel>
    </PageState>
  );
}
