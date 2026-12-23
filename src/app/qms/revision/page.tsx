"use client";

import Link from "next/link";
import { useState } from "react";

import { ClipText } from "@/components/ui/clip-text";
import { fmtDate } from "@/lib/format-date";
import { isRevisionTask } from "@/lib/qms-tasks";

import { useQms } from "../qms-context";
import { DataTable } from "@/components/ui/data-table";
import { Panel } from "@/components/ui/panel";
import { ApprovalBadge, FilterBar, PageState, StatusPill, taskHref, useTaskFilter } from "../qms-ui";

/** Task yang status akhirnya dikembalikan Leader dengan REVISI; hilang dari sini begitu status akhirnya berubah. */
export default function RevisionPage() {
  const { tasks } = useQms();
  const [q, setQ] = useState("");
  const [category, setCategory] = useState("");
  const revisions = tasks.filter(isRevisionTask);
  const rows = useTaskFilter(revisions, q, category);

  return (
    <PageState>
      <Panel
        kicker="Dikembalikan Leader"
        title={`Revision Task (${rows.length})`}
        actions={<FilterBar q={q} setQ={setQ} category={category} setCategory={setCategory} tasks={revisions} />}
      >
        <DataTable
          rows={rows}
          rowKey={(t) => t.key}
          rowHref={taskHref}
          empty="Tidak ada task revisi."
          head={["Request Number", "Customer", "Product Category", "Total Items", "Last Update", "Approval Status", "Status"]}
          row={(t) => [
            <Link key="r" className="mono" href={taskHref(t)}>{t.requestNumber}</Link>,
            <ClipText key="customer">{t.customer}</ClipText>,
            t.categoryLabel,
            `${t.totalItems} item`,
            fmtDate(t.updatedAt),
            <ApprovalBadge key="a" items={t.items} />,
            <StatusPill key="s" status={t.status} />,
          ]}
        />
      </Panel>
    </PageState>
  );
}
