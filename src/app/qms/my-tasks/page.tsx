"use client";

import Link from "next/link";
import { useMemo, useState } from "react";

import type { QmsTask, TaskStatus } from "@/lib/qms-tasks";
import { isOverdue } from "@/lib/qms-tasks";

import { useQms } from "../qms-context";
import { FilterBar, PageState, Panel, TaskTable, taskHref, useTaskFilter } from "../qms-ui";

type View = "table" | "kanban" | "calendar";

const COLUMNS: { status: TaskStatus; hint: string }[] = [
  { status: "Masuk", hint: "Belum dikerjakan" },
  { status: "Drafting", hint: "Sedang dikerjakan" },
  { status: "Hold", hint: "Menunggu informasi" },
  { status: "Done", hint: "Sudah disubmit" },
];

function Kanban({ tasks }: { tasks: QmsTask[] }) {
  return (
    <div className="kanban">
      {COLUMNS.map((col) => {
        const list = tasks.filter((t) => t.status === col.status);
        return (
          <div className="kanban-col" key={col.status}>
            <h3><span>{col.status}</span><span>{list.length}</span></h3>
            {list.map((t) => (
              <Link key={t.key} href={taskHref(t)} className="kanban-card">
                <span className="mono">{t.requestNumber}</span>
                <strong>{t.customer}</strong>
                <span>{t.categoryLabel} · {t.totalItems} item</span>
              </Link>
            ))}
            {list.length === 0 && <span style={{ fontSize: 11, color: "var(--slate-400)" }}>{col.hint}</span>}
          </div>
        );
      })}
    </div>
  );
}

function CalendarView({ tasks, nowMs }: { tasks: QmsTask[]; nowMs: number }) {
  const [offset, setOffset] = useState(0);
  const base = new Date(nowMs);
  const first = new Date(base.getFullYear(), base.getMonth() + offset, 1);
  const startPad = (first.getDay() + 6) % 7;
  const days = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
  const byDay = new Map<string, QmsTask[]>();
  for (const t of tasks) {
    if (!t.deadline) continue;
    const d = new Date(t.deadline);
    const k = `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
    byDay.set(k, [...(byDay.get(k) ?? []), t]);
  }
  const today = new Date(nowMs);
  const cells: (number | null)[] = [...Array(startPad).fill(null), ...Array.from({ length: days }, (_, i) => i + 1)];
  while (cells.length % 7) cells.push(null);

  return (
    <>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "12px 16px 0" }}>
        <strong style={{ fontSize: 13 }}>{first.toLocaleDateString("id-ID", { month: "long", year: "numeric" })}</strong>
        <div className="view-switch">
          <button type="button" onClick={() => setOffset((o) => o - 1)} aria-label="Bulan sebelumnya">‹</button>
          <button type="button" onClick={() => setOffset(0)}>Hari ini</button>
          <button type="button" onClick={() => setOffset((o) => o + 1)} aria-label="Bulan berikutnya">›</button>
        </div>
      </div>
      <div className="calendar">
        {["Sen", "Sel", "Rab", "Kam", "Jum", "Sab", "Min"].map((d) => <div className="cal-head" key={d}>{d}</div>)}
        {cells.map((day, i) => {
          const list = day ? (byDay.get(`${first.getFullYear()}-${first.getMonth()}-${day}`) ?? []) : [];
          const isToday = day !== null && first.getFullYear() === today.getFullYear() && first.getMonth() === today.getMonth() && day === today.getDate();
          return (
            <div key={i} className={`cal-cell${day === null ? " muted" : ""}${isToday ? " today" : ""}`}>
              {day && <span className="cal-day">{day}</span>}
              {list.slice(0, 3).map((t) => (
                <Link key={t.key} href={taskHref(t)} className={`cal-event${isOverdue(t, nowMs) ? " late" : ""}`} title={`${t.requestNumber} · ${t.customer}`}>
                  {t.requestNumber}
                </Link>
              ))}
              {list.length > 3 && <span style={{ color: "var(--slate-500)" }}>+{list.length - 3} lagi</span>}
            </div>
          );
        })}
      </div>
    </>
  );
}

export default function MyTasksPage() {
  const { tasks, nowMs } = useQms();
  const [view, setView] = useState<View>("table");
  const [q, setQ] = useState("");
  const [category, setCategory] = useState("");
  const mine = useMemo(() => tasks.filter((t) => t.status !== "Masuk" && t.status !== "Cancel"), [tasks]);
  const rows = useTaskFilter(mine, q, category);

  return (
    <PageState>
      <Panel
        kicker="Pekerjaan saya"
        title={`My Tasks (${rows.length})`}
        actions={
          <div className="table-tools">
            <FilterBar q={q} setQ={setQ} category={category} setCategory={setCategory} tasks={mine} />
            <div className="view-switch" role="group" aria-label="Tampilan">
              {(["table", "kanban", "calendar"] as const).map((v) => (
                <button key={v} type="button" className={view === v ? "active" : ""} onClick={() => setView(v)}>
                  {v === "table" ? "Table" : v === "kanban" ? "Kanban" : "Calendar"}
                </button>
              ))}
            </div>
          </div>
        }
      >
        {view === "table" && (
          <TaskTable
            tasks={rows}
            cols={["request", "customer", "category", "items", "assigned", "start", "deadline", "remaining", "status", "action"]}
            empty="Belum ada task yang sedang dikerjakan."
          />
        )}
        {view === "kanban" && <Kanban tasks={rows} />}
        {view === "calendar" && <CalendarView tasks={rows} nowMs={nowMs} />}
      </Panel>
    </PageState>
  );
}
