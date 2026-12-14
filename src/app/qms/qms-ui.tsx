"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";

import { fmtDate } from "@/lib/format-date";
import { remainingLabel, type QmsTask, type TaskStatus } from "@/lib/qms-tasks";

import { useQms } from "./qms-context";

const STATUS_CLASS: Record<TaskStatus, string> = {
  "Masuk": "todo",
  "Drafting": "progress",
  Hold: "pending",
  Done: "completed",
  Cancel: "cancelled",
};

export const taskHref = (t: QmsTask) => `/qms/my-tasks/${encodeURIComponent(t.key)}`;

export function StatusPill({ status }: { status: TaskStatus }) {
  return <span className={`badge ${STATUS_CLASS[status]}`}>{status}</span>;
}

export function PageState({ children }: { children: React.ReactNode }) {
  const { loading, error, reload } = useQms();
  if (loading) return <div className="loading">Memuat data…</div>;
  if (error)
    return (
      <div className="error-box" role="alert">
        {error}{" "}
        <button type="button" className="link-button" onClick={reload}>Coba lagi</button>
      </div>
    );
  return <>{children}</>;
}

export function Panel({
  kicker,
  title,
  actions,
  children,
}: {
  kicker?: string;
  title: string;
  actions?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section className="panel">
      <div className="panel-header">
        <div>
          {kicker && <p className="panel-kicker">{kicker}</p>}
          <h2>{title}</h2>
        </div>
        {actions}
      </div>
      {children}
    </section>
  );
}

export function EmptyRow({ text }: { text: string }) {
  return <div className="empty-state">{text}</div>;
}

export const PAGE_SIZES = [10, 25, 50];

/** Pagination sisi klien; halaman kembali ke 1 saat daftar berganti. */
export function usePagination<T>(rows: T[], initialSize = 10) {
  const [page, setPage] = useState(1);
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
  const nums: number[] = [];
  for (let i = Math.max(1, page - 2); i <= Math.min(totalPages, page + 2); i++) nums.push(i);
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
        {nums.map((n) => (
          <button key={n} type="button" className={n === page ? "active" : ""} aria-current={n === page ? "page" : undefined} onClick={() => setPage(n)}>{n}</button>
        ))}
        <button type="button" aria-label="Halaman berikutnya" disabled={page >= totalPages} onClick={() => setPage(page + 1)}>›</button>
      </div>
    </div>
  );
}

const isInteractive = (target: EventTarget) =>
  target instanceof Element && !!target.closest("a,button,input,select,textarea,label");

/** Tabel generik dengan scroll horizontal dan pagination. */
export function DataTable<T>({
  rows,
  head,
  row,
  rowKey,
  empty,
  onRowClick,
  rowHref,
}: {
  rows: T[];
  head: string[];
  row: (r: T, index: number) => React.ReactNode[];
  rowKey: (r: T) => string;
  empty: string;
  onRowClick?: (r: T) => void;
  /** Seluruh baris membuka alamat ini; klik pada tautan/tombol di dalam baris tetap bekerja sendiri. */
  rowHref?: (r: T) => string;
}) {
  const router = useRouter();
  const pg = usePagination(rows);
  const open = onRowClick ?? (rowHref ? (r: T) => router.push(rowHref(r)) : undefined);
  if (rows.length === 0) return <EmptyRow text={empty} />;
  const offset = (pg.page - 1) * pg.pageSize;
  return (
    <>
      <div className="table-wrap" tabIndex={0} aria-label="Tabel data, geser untuk melihat kolom lain">
        <table>
          <thead><tr>{head.map((h) => <th key={h}>{h}</th>)}</tr></thead>
          <tbody>
            {pg.slice.map((r, i) => (
              <tr
                key={rowKey(r)}
                className={open ? "clickable" : undefined}
                tabIndex={open ? 0 : undefined}
                onClick={open ? (e) => !isInteractive(e.target) && open(r) : undefined}
                onKeyDown={open ? (e) => e.key === "Enter" && e.target === e.currentTarget && open(r) : undefined}
              >
                {row(r, offset + i).map((c, j) => <td key={j}>{c}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Pager {...pg} />
    </>
  );
}

type Col = "request" | "customer" | "requestor" | "category" | "items" | "assigned" | "start" | "deadline" | "remaining" | "status" | "action";

const HEAD: Record<Col, string> = {
  request: "Request Number",
  customer: "Customer",
  requestor: "Requestor",
  category: "Product Category",
  items: "Total Items",
  assigned: "Assigned Date",
  start: "Start Date",
  deadline: "Deadline",
  remaining: "Remaining Time",
  status: "Status",
  action: "Action",
};

export function TaskTable({
  tasks,
  cols,
  actionLabel,
  onAction,
  onRowClick,
  empty = "Belum ada task.",
}: {
  tasks: QmsTask[];
  cols: Col[];
  actionLabel?: string;
  onAction?: (t: QmsTask) => void;
  onRowClick?: (t: QmsTask) => void;
  empty?: string;
}) {
  const { nowMs } = useQms();
  const cell = (t: QmsTask, c: Col): React.ReactNode => {
    switch (c) {
      case "request":
        return onRowClick ? <span className="mono">{t.requestNumber}</span> : <Link className="mono" href={taskHref(t)}>{t.requestNumber}</Link>;
      case "customer": return t.customer;
      case "requestor": return t.requestor;
      case "category": return t.categoryLabel;
      case "items": return `${t.totalItems} item · ${t.totalQty} unit`;
      case "assigned": return fmtDate(t.assignedDate);
      case "start": return fmtDate(t.startDate);
      case "deadline": return fmtDate(t.deadline);
      case "remaining": return remainingLabel(t.deadline, nowMs);
      case "status": return <StatusPill status={t.status} />;
      case "action":
        return (
          <div style={{ display: "flex", gap: 12 }}>
            <Link className="link-button" href={taskHref(t)}>View</Link>
            {onAction && actionLabel && (
              <button type="button" className="link-button" onClick={() => onAction(t)}>{actionLabel}</button>
            )}
          </div>
        );
    }
  };
  return (
    <DataTable
      rows={tasks}
      head={cols.map((c) => HEAD[c])}
      row={(t) => cols.map((c) => cell(t, c))}
      rowKey={(t) => t.key}
      onRowClick={onRowClick}
      rowHref={onRowClick ? undefined : taskHref}
      empty={empty}
    />
  );
}

export function useTaskFilter(tasks: QmsTask[], q: string, category: string) {
  const needle = q.trim().toLowerCase();
  return tasks.filter(
    (t) =>
      (!category || t.category === category) &&
      (!needle || [t.requestNumber, t.customer, t.requestor, t.klpd].some((v) => v.toLowerCase().includes(needle))),
  );
}

export function FilterBar({
  q,
  setQ,
  category,
  setCategory,
  tasks,
}: {
  q: string;
  setQ: (v: string) => void;
  category: string;
  setCategory: (v: string) => void;
  tasks: QmsTask[];
}) {
  const cats = Array.from(new Map(tasks.map((t) => [t.category, t.categoryLabel])));
  return (
    <div className="table-tools">
      <label className="search-box">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M10 2a8 8 0 1 0 4.9 14.3l5.4 5.4 1.4-1.4-5.4-5.4A8 8 0 0 0 10 2Zm0 2a6 6 0 1 1 0 12 6 6 0 0 1 0-12Z" /></svg>
        <input aria-label="Cari task" placeholder="Cari request, customer, requestor" value={q} onChange={(e) => setQ(e.target.value)} />
      </label>
      <select aria-label="Filter kategori" value={category} onChange={(e) => setCategory(e.target.value)}>
        <option value="">Semua kategori</option>
        {cats.map(([k, label]) => <option key={k} value={k}>{label}</option>)}
      </select>
    </div>
  );
}
