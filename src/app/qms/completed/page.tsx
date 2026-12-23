"use client";

import Link from "next/link";
import { useState } from "react";

import { ClipText } from "@/components/ui/clip-text";
import { fmtDate } from "@/lib/format-date";
import { completedAtOf } from "@/lib/qms-tasks";

import { useQms } from "../qms-context";
import { DataTable } from "@/components/ui/data-table";
import { Panel } from "@/components/ui/panel";
import { FilterBar, PageState, taskHref, useTaskFilter } from "../qms-ui";

function duration(start: string | null, end: string | null): string {
  if (!start || !end) return "-";
  const h = Math.max(0, Math.round((new Date(end).getTime() - new Date(start).getTime()) / 3_600_000));
  return h >= 24 ? `${Math.floor(h / 24)} hari` : `${h} jam`;
}

export default function CompletedPage() {
  const { tasks } = useQms();
  const [q, setQ] = useState("");
  const [category, setCategory] = useState("");
  const done = tasks.filter((t) => t.status === "Done");
  const rows = useTaskFilter(done, q, category);

  return (
    <PageState>
      <Panel
        kicker="Sudah disubmit"
        title={`Completed Tasks (${rows.length})`}
        actions={<FilterBar q={q} setQ={setQ} category={category} setCategory={setCategory} tasks={done} />}
      >
        <DataTable
          rows={rows}
          rowKey={(t) => t.key}
          rowHref={taskHref}
          empty="Belum ada task selesai."
          head={["Request Number", "Customer", "Product Category", "Total Items", "Completed Date", "Processing Duration", "Submitted By", "Compilation Status"]}
          row={(t) => {
            const siblings = tasks.filter((x) => x.requestNumber === t.requestNumber);
            const allDone = siblings.every((x) => x.status === "Done" || x.status === "Cancel");
            const doneAt = completedAtOf(t.items);
            return [
              <Link key="r" className="mono" href={taskHref(t)}>{t.requestNumber}</Link>,
              <ClipText key="customer">{t.customer}</ClipText>,
              t.categoryLabel,
              `${t.totalItems} item`,
              fmtDate(doneAt),
              duration(t.startDate, doneAt),
              t.pic,
              <span key="c" className={`badge ${allDone ? "completed" : "todo"}`}>{allDone ? "Ready for Compilation" : "Waiting for Other Categories"}</span>,
            ];
          }}
        />
      </Panel>
    </PageState>
  );
}
