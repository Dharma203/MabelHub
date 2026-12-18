"use client";

import { Check, X } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";

import { AsyncState } from "@/components/ui/async-state";
import { DataTable } from "@/components/ui/data-table";
import { SearchBox } from "@/components/ui/search-box";
import { ToneBadge, type BadgeTone } from "@/components/ui/tone-badge";
import { fmtDate } from "@/lib/format-date";
import { partialItemState, slaRemaining, type QmsTask, type TaskStatus } from "@/lib/qms-tasks";

import { useQms } from "./qms-context";

export const STATUS_TONE: Record<TaskStatus, BadgeTone> = {
  "Masuk": "todo",
  "Drafting": "progress",
  Hold: "pending",
  Done: "completed",
  Cancel: "cancelled",
};

export const taskHref = (t: QmsTask) => `/qms/new-task/${encodeURIComponent(t.key)}`;

/** Partial item: ceklis hijau = ada barang yang realisasinya kurang dari pengajuan; X merah = semua sesuai pengajuan. */
export function PartialItemMark({ items }: { items: { qty?: number | string; realisasiPengajuan?: number | string }[] }) {
  const state = partialItemState(items);
  if (!state) return <>-</>;
  const partial = state === "partial";
  const Icon = partial ? Check : X;
  return (
    <span
      role="img"
      aria-label={partial ? "Partial item: realisasi kurang dari pengajuan" : "Realisasi sesuai pengajuan"}
      title={partial ? "Partial item: realisasi kurang dari pengajuan" : "Realisasi sesuai pengajuan"}
      style={{ display: "inline-flex", color: partial ? "#15803d" : "#b91c1c" }}
    >
      <Icon size={18} strokeWidth={3} aria-hidden="true" />
    </span>
  );
}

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

export function StatusPill({ status }: { status: TaskStatus }) {
  return <ToneBadge tone={STATUS_TONE[status]}>{status}</ToneBadge>;
}

export function PageState({ children }: { children: React.ReactNode }) {
  const { loading, error, reload } = useQms();
  return <AsyncState loading={loading} error={error} onRetry={reload}>{children}</AsyncState>;
}

type Col = "request" | "customer" | "requestor" | "category" | "items" | "progress" | "partial" | "assigned" | "start" | "deadline" | "sla" | "status" | "action";

const HEAD: Record<Col, string> = {
  request: "Request Number",
  customer: "Customer",
  requestor: "Requestor",
  category: "Product Category",
  items: "Total Items",
  progress: "Item Done",
  partial: "Partial Item",
  assigned: "Assigned Date",
  start: "Start Date",
  deadline: "Deadline",
  sla: "Remaining Time",
  status: "Status",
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
      case "customer": return t.customer;
      case "requestor": return t.requestor;
      case "category": return t.categoryLabel;
      case "items": return `${t.totalItems} item · ${t.totalQty} unit`;
      case "progress": return <ItemDoneBar items={t.items} />;
      case "partial": return <PartialItemMark items={t.items} />;
      case "assigned": return fmtDate(t.assignedDate);
      case "start": return fmtDate(t.startDate);
      case "deadline": return fmtDate(t.deadline);
      case "sla": return t.status === "Done" ? "-" : <SlaTimer assignedDate={t.assignedDate} />;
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
