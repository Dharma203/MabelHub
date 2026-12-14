"use client";

import Link from "next/link";

import { AsyncState } from "@/components/ui/async-state";
import { DataTable } from "@/components/ui/data-table";
import { SearchBox } from "@/components/ui/search-box";
import { ToneBadge, type BadgeTone } from "@/components/ui/tone-badge";
import { fmtDate } from "@/lib/format-date";
import { remainingLabel, type QmsTask, type TaskStatus } from "@/lib/qms-tasks";

import { useQms } from "./qms-context";

const STATUS_TONE: Record<TaskStatus, BadgeTone> = {
  "Masuk": "todo",
  "Drafting": "progress",
  Hold: "pending",
  Done: "completed",
  Cancel: "cancelled",
};

export const taskHref = (t: QmsTask) => `/qms/my-tasks/${encodeURIComponent(t.key)}`;

export function StatusPill({ status }: { status: TaskStatus }) {
  return <ToneBadge tone={STATUS_TONE[status]}>{status}</ToneBadge>;
}

export function PageState({ children }: { children: React.ReactNode }) {
  const { loading, error, reload } = useQms();
  return <AsyncState loading={loading} error={error} onRetry={reload}>{children}</AsyncState>;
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
      <SearchBox bare value={q} onChange={setQ} label="Cari task" placeholder="Cari request, customer, requestor" />
      <select aria-label="Filter kategori" value={category} onChange={(e) => setCategory(e.target.value)}>
        <option value="">Semua kategori</option>
        {cats.map(([k, label]) => <option key={k} value={k}>{label}</option>)}
      </select>
    </div>
  );
}
