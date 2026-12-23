"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";

import { AsyncState } from "@/components/ui/async-state";
import { Pager } from "@/components/ui/data-table";
import { EmptyRow, Panel } from "@/components/ui/panel";
import { SearchBox } from "@/components/ui/search-box";
import { ToneBadge } from "@/components/ui/tone-badge";
import { useSupplierOptions } from "@/hooks/use-supplier-options";
import { fmtDateTime } from "@/lib/format-date";
import type { SupplierDoc } from "@/lib/supplier";

import { useQms } from "../qms-context";
import { VendorModal } from "../vendor-modal";

type Row = Omit<SupplierDoc, "created_at" | "updated_at" | "deleted_at" | "deleted_by"> & { _id: string; updated_at: string };
type Pagination = { page: number; pageSize: number; total: number; totalPages: number };

const PAGE_SIZE = 25;
const HEAD = ["Perusahaan", "Vendor", "Kategori", "Tahun", "PIC", "No Telepon", "TOP", "Diperbarui"];

export default function VendorPage() {
  const router = useRouter();
  const { notify } = useQms();
  const { companies } = useSupplierOptions();
  const [q, setQ] = useState("");
  const [term, setTerm] = useState("");
  const [page, setPage] = useState(1);
  const [rows, setRows] = useState<Row[]>([]);
  const [pagination, setPagination] = useState<Pagination>({ page: 1, pageSize: PAGE_SIZE, total: 0, totalPages: 1 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [adding, setAdding] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    const t = setTimeout(() => {
      setTerm(q);
      setPage(1);
    }, 350);
    return () => clearTimeout(t);
  }, [q]);

  useEffect(() => {
    const controller = new AbortController();
    (async () => {
      setLoading(true);
      setError("");
      try {
        const params = new URLSearchParams({ q: term, page: String(page), pageSize: String(PAGE_SIZE), sort: "updated_at", dir: "desc" });
        const res = await fetch(`/api/supplier?${params}`, { cache: "no-store", credentials: "include", signal: controller.signal });
        const json = (await res.json().catch(() => ({}))) as { data?: Row[]; pagination?: Pagination; error?: string };
        if (!res.ok) throw new Error(json.error ?? "Gagal memuat vendor");
        setRows(json.data ?? []);
        if (json.pagination) setPagination(json.pagination);
      } catch (err) {
        if (!controller.signal.aborted) setError(err instanceof Error ? err.message : "Gagal memuat vendor");
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    })();
    return () => controller.abort();
  }, [term, page, reloadKey]);

  const reload = useCallback(() => setReloadKey((k) => k + 1), []);

  return (
    <Panel
      kicker="Product & Data"
      title={`Vendor (${pagination.total})`}
      actions={
        <div className="table-tools">
          <SearchBox bare label="Cari vendor" placeholder="Cari vendor, perusahaan, PIC" value={q} onChange={setQ} />
          <button type="button" className="primary-button" onClick={() => setAdding(true)}>Tambah Vendor</button>
        </div>
      }
    >
      <AsyncState loading={loading} error={error} onRetry={reload}>
        {rows.length === 0 ? (
          <EmptyRow text={term ? "Vendor tidak ditemukan." : "Belum ada vendor."} />
        ) : (
          <>
            <div className="table-wrap" tabIndex={0} aria-label="Tabel vendor, geser untuk melihat kolom lain">
              <table className="stack">
                <thead><tr>{HEAD.map((h) => <th key={h}>{h}</th>)}</tr></thead>
                <tbody>
                  {rows.map((r) => (
                    <tr
                      key={r._id}
                      className="clickable"
                      tabIndex={0}
                      onClick={() => router.push(`/qms/vendor/${r._id}`)}
                      onKeyDown={(e) => e.key === "Enter" && router.push(`/qms/vendor/${r._id}`)}
                    >
                      <td data-label={HEAD[0]}>{r.perusahaan}</td>
                      <td data-label={HEAD[1]} data-primary=""><strong>{r.name}</strong></td>
                      <td data-label={HEAD[2]}>{r.kategori ?? "-"}</td>
                      <td data-label={HEAD[3]}>{r.tahun}</td>
                      <td data-label={HEAD[4]}>{r.pic_name ?? "-"}</td>
                      <td data-label={HEAD[5]}>{r.no_telepon ?? "-"}</td>
                      <td data-label={HEAD[6]}>{r.is_top ? <ToneBadge tone="completed">TOP {r.tahun_top ?? ""}</ToneBadge> : "-"}</td>
                      <td data-label={HEAD[7]}>{fmtDateTime(r.updated_at)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pager page={pagination.page} setPage={setPage} pageSize={pagination.pageSize} total={pagination.total} totalPages={pagination.totalPages} />
          </>
        )}
      </AsyncState>
      {adding && (
        <VendorModal
          companies={companies}
          company=""
          kategori=""
          onClose={() => setAdding(false)}
          onSaved={({ name }) => {
            setAdding(false);
            notify(`Vendor ${name} ditambahkan`);
            reload();
          }}
        />
      )}
    </Panel>
  );
}
