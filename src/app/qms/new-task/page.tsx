"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";

import type { QmsTask, TaskStatus } from "@/lib/qms-tasks";
import { isOverdue } from "@/lib/qms-tasks";

import { useQms } from "../qms-context";
import { Panel } from "@/components/ui/panel";
import { ViewSwitch } from "@/components/ui/view-switch";
import { FilterBar, PageState, STATUS_TONE, TaskTable, taskHref, useTaskFilter } from "../qms-ui";

type View = "table" | "kanban" | "calendar";

const COLUMNS: { status: TaskStatus; hint: string }[] = [
  { status: "Masuk", hint: "Belum dikerjakan" },
  { status: "Drafting", hint: "Sedang dikerjakan" },
  { status: "Hold", hint: "Menunggu informasi" },
  { status: "Done", hint: "Sudah disubmit" },
];

const CAL_LEGEND = [
  { tone: STATUS_TONE.Drafting, label: "Drafting" },
  { tone: STATUS_TONE.Hold, label: "Hold" },
  { tone: STATUS_TONE.Done, label: "Done" },
  { tone: "cancel", label: "Cancel" },
  { tone: "late", label: "Lewat deadline" },
];

const eventTone = (t: QmsTask, nowMs: number) =>
  t.status === "Cancel" ? "cancel" : isOverdue(t, nowMs) ? "late" : STATUS_TONE[t.status];

function CalEvent({ t, nowMs }: { t: QmsTask; nowMs: number }) {
  const tone = eventTone(t, nowMs);
  return (
    <Link href={taskHref(t)} className={`cal-event ${tone}`} title={`${t.requestNumber} · ${t.customer} · ${tone === "late" ? "Lewat deadline" : t.status}`}>
      {t.requestNumber}
    </Link>
  );
}

function MoreEvents({ list, nowMs, alignRight }: { list: QmsTask[]; nowMs: number; alignRight: boolean }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent | KeyboardEvent) => {
      if (e instanceof KeyboardEvent ? e.key === "Escape" : !ref.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", close);
    };
  }, [open]);
  return (
    <div className="cal-more-wrap" ref={ref}>
      <button type="button" className="cal-more" aria-expanded={open} onClick={() => setOpen((o) => !o)}>+{list.length} lagi</button>
      {open && (
        <div className={`cal-pop${alignRight ? " right" : ""}`} role="dialog" aria-label="Task lainnya di tanggal ini">
          {list.map((t) => <CalEvent key={t.key} t={t} nowMs={nowMs} />)}
        </div>
      )}
    </div>
  );
}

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
              {list.slice(0, 3).map((t) => <CalEvent key={t.key} t={t} nowMs={nowMs} />)}
              {list.length > 3 && <MoreEvents list={list.slice(3)} nowMs={nowMs} alignRight={i % 7 >= 4} />}
            </div>
          );
        })}
      </div>
      <ul className="cal-legend" aria-label="Keterangan warna status">
        {CAL_LEGEND.map(({ tone, label }) => (
          <li key={tone}><span className={`cal-dot ${tone}`} aria-hidden="true" />{label}</li>
        ))}
      </ul>
    </>
  );
}

export default function MyTasksPage() {
  const { tasks, nowMs } = useQms();
  const VIEWS = [
    { value: "table", label: "Table" },
    { value: "kanban", label: "Kanban" },
    { value: "calendar", label: "Calendar" },
  ] as const;
  const [view, setView] = useState<View>("table");
  const [q, setQ] = useState("");
  const [category, setCategory] = useState("");
  const mine = useMemo(() => tasks.filter((t) => t.status !== "Masuk" && t.status !== "Cancel"), [tasks]);
  const rows = useTaskFilter(mine, q, category);
  // Kalender juga menampilkan Cancel supaya terlihat (oranye); tabel/kanban tetap tanpa Cancel.
  const calendarRows = useTaskFilter(useMemo(() => tasks.filter((t) => t.status !== "Masuk"), [tasks]), q, category);

  return (
    <PageState>
      <Panel
        kicker="Pekerjaan saya"
        title={`New Task (${rows.length})`}
        actions={
          <div className="table-tools">
            <FilterBar q={q} setQ={setQ} category={category} setCategory={setCategory} tasks={mine} />
            <ViewSwitch label="Tampilan" value={view} onChange={setView} options={VIEWS} />
          </div>
        }
      >
        {view === "table" && (
          <TaskTable
            tasks={rows}
            cols={["request", "customer", "category", "items", "progress", "partial", "assigned", "start", "deadline", "sla", "status"]}
            empty="Belum ada task yang sedang dikerjakan."
          />
        )}
        {view === "kanban" && <Kanban tasks={rows} />}
        {view === "calendar" && <CalendarView tasks={calendarRows} nowMs={nowMs} />}
      </Panel>
    </PageState>
  );
}
