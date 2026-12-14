"use client";

import { useEffect, useState } from "react";

import { fmtDateTime } from "@/lib/format-date";

import { Pager } from "@/components/ui/data-table";
import { EmptyRow, Panel } from "@/components/ui/panel";

const LIMIT = 15;

type Notif = { id: string; title?: string; message?: string; type?: string; read?: boolean; isRead?: boolean; createdAt?: string };

export default function NotificationsPage() {
  const [items, setItems] = useState<Notif[]>([]);
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [error, setError] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    (async () => {
      try {
        const res = await fetch(`/api/notifications?limit=${LIMIT}&page=${page}`, { cache: "no-store", credentials: "include", signal: controller.signal });
        const json = (await res.json().catch(() => ({}))) as { items?: Notif[]; total?: number; error?: string };
        if (!res.ok) throw new Error(json.error ?? "Gagal memuat notifikasi");
        setItems(json.items ?? []);
        setTotal(json.total ?? 0);
      } catch (e) {
        if (e instanceof DOMException && e.name === "AbortError") return;
        setError(e instanceof Error ? e.message : "Gagal memuat notifikasi");
      } finally {
        setLoading(false);
      }
    })();
    return () => controller.abort();
  }, [page]);

  return (
    <Panel kicker="Pemberitahuan" title="Notifications">
      {error && <div className="error-box" role="alert" style={{ margin: 16 }}>{error}</div>}
      {loading ? (
        <div className="loading">Memuat data…</div>
      ) : items.length === 0 ? (
        <EmptyRow text="Belum ada notifikasi." />
      ) : (
        items.map((n) => (
          <div className="list-row" key={n.id}>
            <span className={`list-dot${n.read || n.isRead ? " read" : ""}`} />
            <div><strong>{n.title ?? n.type ?? "Notifikasi"}</strong><p>{n.message}</p></div>
            <time>{fmtDateTime(n.createdAt)}</time>
          </div>
        ))
      )}
      <Pager page={page} setPage={setPage} total={total} totalPages={Math.max(1, Math.ceil(total / LIMIT))} />
    </Panel>
  );
}
