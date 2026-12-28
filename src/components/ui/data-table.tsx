"use client";

import { useRouter } from "next/navigation";
import { Fragment, useMemo, useState } from "react";

import { pageItems } from "@/lib/pagination";

import { EmptyRow } from "./panel";

export const PAGE_SIZES = [10, 25, 50];

/** Pagination sisi klien; halaman kembali ke 1 saat daftar berganti. */
export function usePagination<T>(rows: T[], initialSize = 10, initialPage = 1) {
  const [page, setPage] = useState(initialPage);
  const [pageSize, setPageSize] = useState(initialSize);
  const totalPages = Math.max(1, Math.ceil(rows.length / pageSize));
  const current = Math.min(page, totalPages);
  const slice = useMemo(() => rows.slice((current - 1) * pageSize, current * pageSize), [rows, current, pageSize]);
  const changeSize = (n: number) => {
    setPageSize(n);
    setPage(1);
  };
  return { slice, page: current, setPage, pageSize, setPageSize: changeSize, total: rows.length, totalPages };
}

export function Pager({
  page,
  setPage,
  pageSize,
  setPageSize,
  total,
  totalPages,
}: {
  page: number;
  setPage: (p: number) => void;
  pageSize?: number;
  setPageSize?: (n: number) => void;
  total: number;
  totalPages: number;
}) {
  if (total === 0) return null;
  const from = pageSize ? (page - 1) * pageSize + 1 : null;
  const to = pageSize ? Math.min(total, page * pageSize) : null;
  return (
    <div className="table-footer">
      <span>
        {from !== null ? `Menampilkan ${from}–${to} dari ${total}` : `${total} data`}
        {pageSize && setPageSize && (
          <>
            {" · "}
            <select aria-label="Baris per halaman" value={pageSize} onChange={(e) => setPageSize(Number(e.target.value))} style={{ border: "1px solid var(--slate-200)", borderRadius: 6, padding: "3px 4px", fontSize: 11 }}>
              {PAGE_SIZES.map((n) => <option key={n} value={n}>{n} / halaman</option>)}
            </select>
          </>
        )}
      </span>
      <div className="pagination">
        <button type="button" aria-label="Halaman sebelumnya" disabled={page <= 1} onClick={() => setPage(page - 1)}>‹</button>
        {pageItems(page, totalPages).map((n, i) =>
          n === "gap" ? (
            <span key={`gap-${i}`} className="page-gap" aria-hidden="true">…</span>
          ) : (
            <button key={n} type="button" className={n === page ? "page-num active" : "page-num"} aria-label={`Halaman ${n}`} aria-current={n === page ? "page" : undefined} onClick={() => setPage(n)}>{n}</button>
          ),
        )}
        <button type="button" aria-label="Halaman berikutnya" disabled={page >= totalPages} onClick={() => setPage(page + 1)}>›</button>
      </div>
    </div>
  );
}

const isInteractive = (target: EventTarget) =>
  target instanceof Element && !!target.closest("a,button,input,select,textarea,label");

/** Tabel generik dengan scroll horizontal, pagination, dan baris yang bisa diklik. */
export function DataTable<T>({
  rows,
  head,
  row,
  rowKey,
  empty,
  onRowClick,
  rowHref,
  expand,
  initialExpanded,
  foot,
  noPager,
}: {
  rows: T[];
  head: string[];
  row: (r: T, index: number) => React.ReactNode[];
  rowKey: (r: T) => string;
  empty: string;
  onRowClick?: (r: T) => void;
  /** Seluruh baris membuka alamat ini; klik pada tautan/tombol di dalam baris tetap bekerja sendiri. */
  rowHref?: (r: T) => string;
  /** Isi detail di bawah baris; bila diisi, tiap baris mendapat tombol buka/tutup. */
  expand?: (r: T) => React.ReactNode;
  /** Kunci baris yang langsung terbuka saat tabel tampil (halamannya ikut dipilih). */
  initialExpanded?: string;
  /** Baris terakhir (mis. total), satu isi per kolom `head`; dihitung pemanggil dari semua baris. */
  foot?: React.ReactNode[];
  /** Tampilkan semua baris tanpa pagination. */
  noPager?: boolean;
}) {
  const [expanded, setExpanded] = useState<string | null>(expand && initialExpanded ? initialExpanded : null);
  const router = useRouter();
  const startIndex = initialExpanded ? rows.findIndex((r) => rowKey(r) === initialExpanded) : -1;
  const pg = usePagination(rows, 10, startIndex >= 0 ? Math.floor(startIndex / 10) + 1 : 1);
  const toggle = (r: T) => setExpanded((k) => (k === rowKey(r) ? null : rowKey(r)));
  const open = onRowClick ?? (rowHref ? (r: T) => router.push(rowHref(r)) : expand ? toggle : undefined);
  if (rows.length === 0) return <EmptyRow text={empty} />;
  const offset = noPager ? 0 : (pg.page - 1) * pg.pageSize;
  return (
    <>
      <div className="table-wrap" tabIndex={0} aria-label="Tabel data, geser untuk melihat kolom lain">
        <table className={expand ? "stack expandable" : "stack"}>
          <thead><tr>{expand && <th className="expand-col"><span className="sr-only">Detail</span></th>}{head.map((h) => <th key={h}>{h}</th>)}</tr></thead>
          <tbody>
            {(noPager ? rows : pg.slice).map((r, i) => (
              <Fragment key={rowKey(r)}>
              <tr
                className={[open ? "clickable" : "", expand && expanded === rowKey(r) ? "row-open" : ""].filter(Boolean).join(" ") || undefined}
                tabIndex={open ? 0 : undefined}
                onClick={open ? (e) => !isInteractive(e.target) && open(r) : undefined}
                onKeyDown={open ? (e) => e.key === "Enter" && e.target === e.currentTarget && open(r) : undefined}
              >
                {expand && (
                  <td className="expand-col" data-label="">
                    <button type="button" className="icon-button" aria-expanded={expanded === rowKey(r)} aria-label={expanded === rowKey(r) ? "Tutup detail" : "Lihat detail"} onClick={() => toggle(r)}>
                      <span aria-hidden="true">{expanded === rowKey(r) ? "▾" : "▸"}</span>
                    </button>
                  </td>
                )}
                {row(r, offset + i).map((c, j) => <td key={j} data-label={head[j]} data-primary={j === 0 ? "" : undefined}>{c}</td>)}
              </tr>
              {expand && expanded === rowKey(r) && (
                <tr className="row-detail">
                  <td colSpan={head.length + 1}>{expand(r)}</td>
                </tr>
              )}
              </Fragment>
            ))}
          </tbody>
          {foot && <tfoot><tr>{expand && <th className="expand-col" />}{foot.map((c, j) => <th key={j} scope={j === 0 ? "row" : undefined}>{c}</th>)}</tr></tfoot>}
        </table>
      </div>
      {!noPager && <Pager {...pg} />}
    </>
  );
}
