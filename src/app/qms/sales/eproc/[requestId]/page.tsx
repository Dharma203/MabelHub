"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";

import { categoryLabel } from "@/lib/roles";
import { fmtDate } from "@/lib/format-date";
import { formatRupiah } from "@/lib/format-rupiah";

import { RequestStatusPill } from "../../../qms-portal-ui";
import { DataTable } from "@/components/ui/data-table";
import { EmptyRow, Panel } from "@/components/ui/panel";

type Item = {
  id?: string;
  merek?: string;
  kategori?: string;
  subKategori?: string;
  spesifikasi?: string;
  qty?: number | string;
  paguPerItem?: number | string;
  hargaTayang?: number | string;
  statusBarangAdmin?: string;
  catatanAdminItem?: string;
};

type Detail = {
  requestId: string;
  requestor?: string;
  pemohon?: string;
  klpd?: string;
  segmen?: string;
  lokasi?: string;
  catatan?: string;
  deadlineUsulan?: string | null;
  tanggalSubmit?: string | null;
  statusUsulan?: string | null;
  statusAkhir?: string | null;
  perusahaan?: string;
  takenByAdminName?: string | null;
  items?: Item[];
};

type State = { rid: string; row: Detail | null; error: string };

const dash = (v: unknown) => (v === undefined || v === null || v === "" ? "-" : String(v));

/** Detail baca-saja request milik Sales; datanya dari daftar yang sudah dibatasi per pemilik. */
export default function SalesRequestDetailPage() {
  const params = useParams<{ requestId: string }>();
  const rid = decodeURIComponent(params.requestId ?? "");
  const [state, setState] = useState<State | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    (async () => {
      let next: State;
      try {
        const qs = new URLSearchParams({ paginated: "1", q: rid, pageSize: "25" });
        const res = await fetch(`/api/e-procurement/requests?${qs}`, { cache: "no-store", credentials: "include", signal: controller.signal });
        const json = (await res.json().catch(() => ({}))) as { data?: Detail[]; error?: string };
        if (!res.ok) throw new Error(json.error ?? "Gagal memuat request");
        next = { rid, row: (json.data ?? []).find((r) => r.requestId === rid) ?? null, error: "" };
      } catch (e) {
        if (e instanceof DOMException && e.name === "AbortError") return;
        next = { rid, row: null, error: e instanceof Error ? e.message : "Gagal memuat request" };
      }
      if (!controller.signal.aborted) setState(next);
    })();
    return () => controller.abort();
  }, [rid]);

  if (!state || state.rid !== rid) return <div className="loading">Memuat data…</div>;
  if (state.error) return <div className="error-box" role="alert">{state.error}</div>;

  const row = state.row;
  if (!row) {
    return (
      <Panel title="Request tidak ditemukan">
        <EmptyRow text="Request tidak ada atau bukan milik Anda." />
        <div className="form-actions"><Link className="secondary-button" href="/qms/sales/eproc">Kembali</Link></div>
      </Panel>
    );
  }

  const items = row.items ?? [];
  const fields: [string, React.ReactNode][] = [
    ["Requestor", dash(row.requestor)],
    ["Pemohon", dash(row.pemohon)],
    ["KLPD", dash(row.klpd)],
    ["Segmen", dash(row.segmen)],
    ["Lokasi", dash(row.lokasi)],
    ["Tanggal Masuk", fmtDate(row.tanggalSubmit ?? null)],
    ["Deadline", fmtDate(row.deadlineUsulan ?? null)],
    ["Dikerjakan Oleh", dash(row.takenByAdminName)],
    ["Status Akhir", dash(row.statusAkhir)],
    ["Perusahaan", dash(row.perusahaan)],
  ];

  return (
    <>
      <Panel
        kicker="Request E-Procurement"
        title={row.requestId}
        actions={<RequestStatusPill status={row.statusUsulan} />}
      >
        <div className="panel-body">
          <dl className="kv-grid">
            {fields.map(([label, value]) => (
              <div className="kv" key={label}><dt>{label}</dt><dd>{value}</dd></div>
            ))}
          </dl>
          {row.catatan && <p className="page-lead" style={{ marginBottom: 0 }}>Catatan: {row.catatan}</p>}
        </div>
        <div className="form-actions"><Link className="secondary-button" href="/qms/sales/eproc">Kembali</Link></div>
      </Panel>

      <Panel kicker="Barang" title={`${items.length} item`}>
        <DataTable
          rows={items}
          rowKey={(it) => it.id ?? `${it.merek}-${it.subKategori}-${it.spesifikasi}`}
          empty="Belum ada barang."
          head={["Merek", "Kategori", "Spesifikasi", "Qty", "Pagu / Item", "Harga Tayang", "Status", "Catatan Admin"]}
          row={(it) => [
            dash(it.merek),
            [it.kategori ? categoryLabel(it.kategori) : "", it.subKategori].filter(Boolean).join(" · ") || "-",
            dash(it.spesifikasi),
            dash(it.qty),
            formatRupiah(it.paguPerItem),
            formatRupiah(it.hargaTayang),
            dash(it.statusBarangAdmin),
            dash(it.catatanAdminItem),
          ]}
        />
      </Panel>
    </>
  );
}
