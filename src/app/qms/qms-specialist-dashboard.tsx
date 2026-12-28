"use client";

import Link from "next/link";
import { useMemo } from "react";

import { fmtDateTime } from "@/lib/format-date";
import {
  completionRate,
  doneTimelinessByMonth,
  countByStatus,
  isDueSoon,
  isOpenTask,
  isOverdue,
} from "@/lib/qms-tasks";

import { useQms } from "./qms-context";
import { GroupedBarChart } from "@/components/ui/grouped-bar-chart";
import { EmptyRow, Panel } from "@/components/ui/panel";
import { PageState, STATUS_ICON, TaskTable, pctTone, taskHref } from "./qms-ui";

const KPIS = [
  { key: "Masuk", label: "Masuk", hint: "Belum dikerjakan", tone: "amber" },
  { key: "Drafting", label: "Drafting", hint: "Sedang dikerjakan", tone: "indigo" },
  { key: "Proses", label: "Proses", hint: "Sebagian barang selesai", tone: "violet" },
  { key: "Hold", label: "Hold", hint: "Menunggu informasi", tone: "slate" },
  { key: "Done", label: "Done", hint: "Sudah disubmit", tone: "green" },
  { key: "Cancel", label: "Cancel", hint: "Dibatalkan", tone: "red" },
] as const;

const TIMELINESS_SERIES = [
  { key: "onTime", label: "Tepat waktu (< 1×24 jam)", color: "#16a34a" },
  { key: "late", label: "> 1 hari – < 3 hari", color: "#f59e0b" },
  { key: "veryLate", label: "≥ 3 hari", color: "#dc2626" },
];

export function SpecialistDashboard() {
  const { tasks, nowMs } = useQms();

  const data = useMemo(() => {
    const counts = countByStatus(tasks);
    const open = tasks.filter(isOpenTask);
    const sorted = [...open].sort(
      (a, b) => new Date(a.deadline ?? 8.64e15).getTime() - new Date(b.deadline ?? 8.64e15).getTime(),
    );
    return {
      counts,
      rate: completionRate(tasks),
      timeliness: doneTimelinessByMonth(tasks, new Date(nowMs).getFullYear()),
      overdue: open.filter((t) => isOverdue(t, nowMs)),
      soon: open.filter((t) => isDueSoon(t, nowMs)),
      workload: sorted.slice(0, 8),
      latest: [...tasks]
        .sort((a, b) => new Date(b.assignedDate ?? 0).getTime() - new Date(a.assignedDate ?? 0).getTime())
        .slice(0, 5),
    };
  }, [tasks, nowMs]);

  return (
    <PageState>
      <section className="stats-grid six" aria-label="Ringkasan task">
        {KPIS.map((k) => (
          <article key={k.key} className="stat-card">
            <div className={`stat-icon ${k.tone === "green" ? "green" : k.tone === "amber" ? "amber" : k.tone === "red" ? "red" : k.tone}`}>
              <svg viewBox="0 0 24 24"><path d={STATUS_ICON[k.key]} /></svg>
            </div>
            <div>
              <p>{k.label}</p>
              <strong>{data.counts[k.key]}</strong>
              <span className="trend neutral">{k.hint}</span>
            </div>
          </article>
        ))}
        <article className="stat-card">
          <div className="stat-icon navy">
            <svg viewBox="0 0 24 24"><path d="M3 3h2v16h16v2H3V3Zm4 10h3v5H7v-5Zm5-6h3v11h-3V7Zm5 3h3v8h-3v-8Z" /></svg>
          </div>
          <div>
            <p>Penyelesaian</p>
            <strong>{data.rate}%</strong>
            <span className="trend positive">{data.counts.total} task</span>
          </div>
        </article>
      </section>

      <Panel kicker="Task Done per bulan" title="Ketepatan Waktu Penyelesaian">
        <div className="panel-body">
          <GroupedBarChart data={data.timeliness} series={TIMELINESS_SERIES} label="Jumlah request done per bulan berdasarkan lama pengerjaan" />
        </div>
      </Panel>

      <div className="content-grid six">
        <Panel kicker="Hari ini" title="My Workload" actions={<Link className="text-button" href="/qms/new-task">Lihat semua</Link>}>
          <TaskTable
            tasks={data.workload}
            cols={["request", "requestor", "customer", "category", "items", "deadline", "status"]}
            empty="Tidak ada task yang perlu dikerjakan."
          />
        </Panel>
        <Panel kicker="Perhatian" title="Deadline">
          <div className="panel-body">
            <dl className="kv-grid" style={{ gridTemplateColumns: "1fr 1fr" }}>
              <div className="kv"><dt>Mendekati deadline</dt><dd>{data.soon.length} task</dd></div>
              <div className="kv"><dt>Lewat deadline</dt><dd style={{ color: data.overdue.length ? "#a63d3d" : undefined }}>{data.overdue.length} task</dd></div>
            </dl>
            <div className="bar" style={{ margin: "18px 0 6px" }} aria-label={`${data.rate} persen selesai`}><span style={{ width: `${data.rate}%`, background: pctTone(data.rate) }} /></div>
            <p className="page-lead" style={{ margin: 0 }}>{data.rate}% task sudah selesai</p>
          </div>
          <div style={{ borderTop: "1px solid var(--slate-100)" }}>
            {data.latest.length === 0 ? (
              <EmptyRow text="Belum ada task masuk." />
            ) : (
              data.latest.map((t) => (
                <Link className="list-row" key={t.key} href={taskHref(t)}>
                  <span className="list-dot" />
                  <div>
                    <strong>{t.requestNumber}</strong>
                    <p>{t.categoryLabel} · {t.customer}</p>
                  </div>
                  <time>{fmtDateTime(t.assignedDate).slice(0, 10)}</time>
                </Link>
              ))
            )}
          </div>
        </Panel>
      </div>
    </PageState>
  );
}
