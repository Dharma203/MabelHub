"use client";

import { useEffect, useState } from "react";

import { AsyncState } from "@/components/ui/async-state";
import { DataTable } from "@/components/ui/data-table";
import { Panel } from "@/components/ui/panel";
import { SearchBox } from "@/components/ui/search-box";
import { ViewSwitch } from "@/components/ui/view-switch";
import { formatRupiah } from "@/lib/format-rupiah";
import { REVIEW_LABELS } from "@/lib/procurement";

import { api, type Project } from "../shared";
import { ProjectLink, WorkspaceState } from "../ui";

type View = "harga" | "supplier";
type Supplier = { _id: string; perusahaan: string; name: string; pic_name: string | null; no_telepon: string | null };

function SupplierTable() {
  const [rows, setRows] = useState<Supplier[] | null>(null);
  const [q, setQ] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    const timer = setTimeout(() => {
      api<{ data: Supplier[] }>(`/api/supplier?pageSize=100&sort=name&dir=asc&q=${encodeURIComponent(q)}`, {
        signal: controller.signal,
      })
        .then((json) => {
          setRows(json.data);
          setError("");
        })
        .catch((e: Error) => {
          if (e.name !== "AbortError") setError(e.message);
        });
    }, 250);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [q]);

  return (
    <>
      <SearchBox value={q} onChange={setQ} placeholder="Cari vendor, PIC, telepon" />
      <AsyncState loading={!rows && !error} error={error}>
        <DataTable
          rows={rows ?? []}
          rowKey={(s) => s._id}
          empty="Supplier tidak ditemukan."
          head={["Vendor", "Perusahaan", "PIC", "Telepon"]}
          row={(s) => [s.name, s.perusahaan, s.pic_name || "-", s.no_telepon || "-"]}
        />
      </AsyncState>
    </>
  );
}

function PriceTable({ data }: { data: Project[] }) {
  const [q, setQ] = useState("");
  const needle = q.trim().toLowerCase();
  const rows = data
    .flatMap((p) => p.items.map((item) => ({ p, item })))
    .filter(({ p, item }) => !needle || [p.code, item.nama].some((v) => v.toLowerCase().includes(needle)));
  return (
    <>
      <SearchBox value={q} onChange={setQ} placeholder="Cari barang atau kode proyek" />
      <DataTable
        rows={rows}
        rowKey={(r) => `${r.p._id}-${r.item.itemId}`}
        empty="Belum ada data referensi."
        head={["Proyek", "Barang", "Supplier", "Harga beli referensi", "Validasi"]}
        row={({ p, item }) => [
          <ProjectLink key="p" id={p._id} code={p.code} tab="referensi" />,
          item.nama,
          item.offers.map((o) => o.supplierName).join(", ") || "Belum diisi",
          item.offers.map((o) => formatRupiah(o.hargaBeli)).join(", ") || "-",
          item.review ? REVIEW_LABELS[item.review.status] : "Belum divalidasi",
        ]}
      />
    </>
  );
}

export default function ReferensiPage() {
  const [view, setView] = useState<View>("harga");
  return (
    <WorkspaceState>
      {({ data }) => (
        <Panel
          kicker="Data Admin Spesialis (read-only)"
          title="Referensi Supplier & Harga"
          actions={
            <ViewSwitch
              label="Jenis referensi"
              value={view}
              onChange={setView}
              options={[
                { value: "harga", label: "Harga per barang" },
                { value: "supplier", label: "Supplier" },
              ]}
            />
          }
        >
          {view === "harga" ? <PriceTable data={data} /> : <SupplierTable />}
        </Panel>
      )}
    </WorkspaceState>
  );
}
