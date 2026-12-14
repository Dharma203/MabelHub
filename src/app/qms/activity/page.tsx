"use client";

import { useEffect, useMemo, useState } from "react";

import { fmtDateTime } from "@/lib/format-date";

import { useQms } from "../qms-context";
import { DataTable } from "@/components/ui/data-table";
import { Panel } from "@/components/ui/panel";
import { PageState } from "../qms-ui";

type Row = { id: string; request: string; action: string; by: string; at: string };

const MAX_REQUESTS = 25;

/** Riwayat nyata dari koleksi eproc_history untuk request terbaru yang terlihat; read-only. */
export default function ActivityPage() {
  const { tasks } = useQms();
  const [rows, setRows] = useState<Row[]>([]);
  const [busy, setBusy] = useState(true);

  const requests = useMemo(
    () =>
      Array.from(new Set(tasks.map((t) => t.requestNumber))).slice(0, MAX_REQUESTS),
    [tasks],
  );

  useEffect(() => {
    const controller = new AbortController();
    (async () => {
      setBusy(true);
      const lists = await Promise.all(
        requests.map(async (rid) => {
          try {
            const res = await fetch(`/api/e-procurement/requests/${encodeURIComponent(rid)}/history`, { credentials: "include", cache: "no-store", signal: controller.signal });
            const json = (await res.json().catch(() => ({}))) as { data?: { _id?: string; action?: string; by?: string; at?: string }[] };
            return (json.data ?? []).map((h, i): Row => ({ id: `${rid}-${h._id ?? i}`, request: rid, action: h.action ?? "-", by: h.by ?? "-", at: h.at ?? "" }));
          } catch {
            return [];
          }
        }),
      );
      if (controller.signal.aborted) return;
      setRows(lists.flat().sort((a, b) => new Date(b.at).getTime() - new Date(a.at).getTime()));
      setBusy(false);
    })();
    return () => controller.abort();
  }, [requests]);

  return (
    <PageState>
      <Panel kicker="Audit trail" title={`Activity History (${rows.length})`}>
        {busy ? (
          <div className="loading">Memuat riwayat…</div>
        ) : (
          <DataTable
            rows={rows}
            rowKey={(r) => r.id}
            empty="Belum ada aktivitas tercatat."
            head={["Activity Date", "Request Number", "Activity", "User"]}
            row={(r) => [fmtDateTime(r.at), <span key="r" className="mono">{r.request}</span>, r.action, r.by]}
          />
        )}
      </Panel>
    </PageState>
  );
}
