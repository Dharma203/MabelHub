"use client";

import Link from "next/link";
import { useState } from "react";

import { ClipText } from "@/components/ui/clip-text";
import { fmtDate } from "@/lib/format-date";
import { isPendingTask, pendingReasonOf } from "@/lib/qms-tasks";

import { useQms } from "../qms-context";
import { DataTable } from "@/components/ui/data-table";
import { Panel } from "@/components/ui/panel";
import { ApprovalBadge, FilterBar, PageState, StatusPill, taskHref, useTaskFilter } from "../qms-ui";

export default function PendingPage() {
  const { tasks } = useQms();
  const [q, setQ] = useState("");
  const [category, setCategory] = useState("");
  const pending = tasks.filter(isPendingTask);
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
          rowHref={taskHref}
          empty="Tidak ada task pending."
          head={["Request Number", "Customer", "Product Category", "Pending Reason", "Pending With", "Last Update", "Approval Status", "Status"]}
          row={(t) => [
            <Link key="r" className="mono" href={taskHref(t)}>{t.requestNumber}</Link>,
            <ClipText key="customer">{t.customer}</ClipText>,
            t.categoryLabel,
            pendingReasonOf(t.items),
            t.requestor,
            fmtDate(t.updatedAt),
            <ApprovalBadge key="a" items={t.items} />,
            <StatusPill key="s" status={t.status} />,
          ]}
        />
      </Panel>
    </PageState>
  );
}
