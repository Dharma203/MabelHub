"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

import { AsyncState } from "@/components/ui/async-state";
import { DataTable } from "@/components/ui/data-table";
import { SearchBox } from "@/components/ui/search-box";
import { ToneBadge, type BadgeTone } from "@/components/ui/tone-badge";
import { ClipText } from "@/components/ui/clip-text";
import { fmtDate } from "@/lib/format-date";
import { slaRemaining, taskApprovalStatus, type QmsTask, type TaskStatus } from "@/lib/qms-tasks";

import { useQms } from "./qms-context";

export const STATUS_TONE: Record<TaskStatus, BadgeTone> = {
  "Masuk": "todo",
  "Drafting": "progress",
  Proses: "processing",
  Hold: "pending",
  Done: "completed",
  Cancel: "cancelled",
};

/** Ikon kartu ringkasan per status, dipakai dashboard Sales dan Admin Spesialis. */
export const STATUS_ICON: Record<TaskStatus, string> = {
  Masuk: "M12 2a10 10 0 1 0 10 10A10 10 0 0 0 12 2Zm1 5v5.4l4 2.4-1 1.7-5-3V7h2Z",
  Drafting: "M3 17.25V21h3.75L17.8 9.94l-3.75-3.75L3 17.25ZM20.7 7.04a1 1 0 0 0 0-1.41l-2.33-2.34a1 1 0 0 0-1.42 0l-1.83 1.83 3.75 3.75 1.83-1.83Z",
  Proses: "M12 4V1L8 5l4 4V6a6 6 0 0 1 5.24 8.91l1.46 1.46A8 8 0 0 0 12 4Zm0 14a6 6 0 0 1-5.24-8.91L5.3 7.63A8 8 0 0 0 12 20v3l4-4-4-4v3Z",
  Hold: "M6 4h4v16H6V4Zm8 0h4v16h-4V4Z",
  Done: "M12 2a10 10 0 1 0 10 10A10 10 0 0 0 12 2Zm-1 15-5-5 1.41-1.41L11 14.17l5.59-5.58L18 10l-7 7Z",
  Cancel: "M12 2a10 10 0 1 0 10 10A10 10 0 0 0 12 2Zm5 13.6L15.6 17 12 13.4 8.4 17 7 15.6 10.6 12 7 8.4 8.4 7l3.6 3.6L15.6 7 17 8.4 13.4 12l3.6 3.6Z",
};

export const taskHref = (t: QmsTask) => `/qms/new-task/${encodeURIComponent(t.key)}`;

/** Warna bar progres mengikuti persentase: merah rendah, kuning sedang, biru tinggi, hijau hanya saat 100%. */
export const pctTone = (pct: number) => (pct < 34 ? "#dc5a5a" : pct < 67 ? "#e3a021" : pct < 100 ? "#3b6fd4" : "#19a974");

/** Progres barang Done: per barang (bukan per kategori), dengan bar dan persentase. */
export function ItemDoneBar({ items }: { items: { statusBarangAdmin?: string }[] }) {
  const done = items.filter((it) => it.statusBarangAdmin?.toLowerCase() === "done").length;
  const pct = items.length ? Math.round((done / items.length) * 100) : 0;
  return (
    <div style={{ minWidth: 120 }}>
      <div className="bar" aria-label={`${pct} persen barang done`}><span style={{ width: `${pct}%`, background: pctTone(pct) }} /></div>
      <small>{done}/{items.length} done · {pct}%</small>
    </div>
  );
}

const APPROVAL_TONE: Record<string, BadgeTone> = { "Full Approved": "completed", "Partial Approved": "progress", Revisi: "urgent", Hold: "pending" };

/** Status approval Leader untuk satu task (Full/Partial Approved, Revisi, Hold); "-" bila belum dinilai. */
export function ApprovalBadge({ items }: { items: ReadonlyArray<{ statusApprovalItem?: string; statusBarangAdmin?: string }> }) {
  const status = taskApprovalStatus(items);
  return status ? <ToneBadge tone={APPROVAL_TONE[status]}>{status}</ToneBadge> : <>-</>;
}

export function StatusPill({ status }: { status: TaskStatus }) {
  return <ToneBadge tone={STATUS_TONE[status]}>{status}</ToneBadge>;
}

export function PageState({ children }: { children: React.ReactNode }) {
  const { loading, error, reload } = useQms();
  return <AsyncState loading={loading} error={error} onRetry={reload}>{children}</AsyncState>;
}

type Col = "request" | "customer" | "requestor" | "category" | "items" | "progress" | "assigned" | "start" | "deadline" | "sla" | "status" | "approval" | "action";

const HEAD: Record<Col, string> = {
  request: "Request Number",
  customer: "Customer",
  requestor: "Requestor",
  category: "Product Category",
  items: "Total Items",
  progress: "Item Done",
  assigned: "Assigned Date",
  start: "Start Date",
  deadline: "Deadline",
  sla: "Remaining Time",
  status: "Status",
  approval: "Status Approval",
  action: "Action",
};

/** Timer 24 jam sejak task masuk; merah saat overdue. */
function SlaTimer({ assignedDate }: { assignedDate: string | null }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);
  const sla = slaRemaining(assignedDate, now);
  if (!sla) return "-";
  return (
    <ToneBadge tone={sla.overdue ? "urgent" : "normal"}>
      <span className="mono">{sla.label}</span>
    </ToneBadge>
  );
}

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
  const cell = (t: QmsTask, c: Col): React.ReactNode => {
    switch (c) {
      case "request":
        return onRowClick ? <span className="mono">{t.requestNumber}</span> : <Link className="mono" href={taskHref(t)}>{t.requestNumber}</Link>;
      case "customer": return <ClipText>{t.customer}</ClipText>;
      case "requestor": return <ClipText>{t.requestor}</ClipText>;
      case "category": return t.categoryLabel;
      case "items": return `${t.totalItems} item · ${t.totalQty} unit`;
      case "progress": return <ItemDoneBar items={t.items} />;
      case "assigned": return fmtDate(t.assignedDate);
      case "start": return fmtDate(t.startDate);
      case "deadline": return fmtDate(t.deadline);
      case "sla": return t.status === "Done" ? "-" : <SlaTimer assignedDate={t.assignedDate} />;
      case "status": return <StatusPill status={t.status} />;
      case "approval": return <ApprovalBadge items={t.items} />;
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
      <SearchBox bare value={q} onChange={setQ} label="Cari task" placeholder="Cari request, customer, requestor" />
      <select aria-label="Filter kategori" value={category} onChange={(e) => setCategory(e.target.value)}>
        <option value="">Semua kategori</option>
        {cats.map(([k, label]) => <option key={k} value={k}>{label}</option>)}
      </select>
    </div>
  );
}
