"use client";

import Link from "next/link";
import { useState } from "react";

import { fmtDate } from "@/lib/format-date";
import { pendingReasonOf } from "@/lib/qms-tasks";

import { useQms } from "../qms-context";
import { DataTable, FilterBar, PageState, Panel, StatusPill, taskHref, useTaskFilter } from "../qms-ui";

export default function PendingPage() {
  const { tasks, act } = useQms();
  const [q, setQ] = useState("");
  const [category, setCategory] = useState("");
  const pending = tasks.filter((t) => t.status === "Hold");
  const rows = useTaskFilter(pending, q, category);

  return (
    <PageState>
      <Panel
        kicker="Menunggu pihak lain"
        title={`Pending Tasks (${rows.length})`}
        actions={<FilterBar q={q} setQ={setQ} category={category} setCategory={setCategory} tasks={pending} />}
      >
        <DataTable
          rows={rows}
          rowKey={(t) => t.key}
          empty="Tidak ada task pending."
          head={["Request Number", "Customer", "Product Category", "Pending Reason", "Pending With", "Last Update", "Status", "Action"]}
          row={(t) => [
            <Link key="r" className="mono" href={taskHref(t)}>{t.requestNumber}</Link>,
            t.customer,
            t.categoryLabel,
            pendingReasonOf(t.items),
            t.requestor,
            fmtDate(t.updatedAt),
            <StatusPill key="s" status={t.status} />,
            <div key="a" style={{ display: "flex", gap: 12 }}>
              <Link className="link-button" href={taskHref(t)}>Update</Link>
              <button
                type="button"
                className="link-button"
                onClick={() =>
                  act(`/api/e-procurement/requests/${encodeURIComponent(t.requestNumber)}/status`, { method: "POST", body: { status: "Drafting" } }, "Task dilanjutkan")
                }
              >
                Resume
              </button>
            </div>,
          ]}
        />
      </Panel>
    </PageState>
  );
}
