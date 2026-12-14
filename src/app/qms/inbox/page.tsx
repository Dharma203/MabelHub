"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";

import type { QmsTask } from "@/lib/qms-tasks";

import { useQms } from "../qms-context";
import { Panel } from "@/components/ui/panel";
import { FilterBar, PageState, TaskTable, taskHref, useTaskFilter } from "../qms-ui";

export default function InboxPage() {
  const router = useRouter();
  const { tasks, act } = useQms();
  const [q, setQ] = useState("");
  const [category, setCategory] = useState("");
  const opening = useRef(false);
  const inbox = tasks.filter((t) => t.status === "Masuk");
  const rows = useTaskFilter(inbox, q, category);

  /** Klik baris = ambil task (status jadi Drafting) lalu buka detailnya. */
  async function openTask(t: QmsTask) {
    if (opening.current) return;
    opening.current = true;
    const ok = await act(
      `/api/e-procurement/requests/${encodeURIComponent(t.requestNumber)}/open`,
      { method: "POST" },
      `${t.requestNumber} dibuka, status Drafting`,
    );
    opening.current = false;
    if (ok) router.push(taskHref(t));
  }

  return (
    <PageState>
      <Panel
        kicker="Task baru · klik baris untuk membuka"
        title={`Task Inbox (${rows.length})`}
        actions={
          <div className="table-tools">
            <FilterBar q={q} setQ={setQ} category={category} setCategory={setCategory} tasks={inbox} />
            <Link className="primary-button" href="/e-procurement" style={{ display: "inline-flex", alignItems: "center" }}>+ Request Baru</Link>
          </div>
        }
      >
        <TaskTable
          tasks={rows}
          cols={["request", "assigned", "requestor", "customer", "category", "items", "deadline", "status"]}
          onRowClick={openTask}
          empty="Inbox kosong. Tidak ada task baru."
        />
      </Panel>
    </PageState>
  );
}
