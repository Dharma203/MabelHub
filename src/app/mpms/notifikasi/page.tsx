"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";

import { AsyncState } from "@/components/ui/async-state";
import { EmptyRow, Panel } from "@/components/ui/panel";
import { fmtDateTime } from "@/lib/format-date";

import { api } from "../shared";

type Notification = { id: string; title: string; message: string; isRead: boolean; link?: string; createdAt: string };

export default function NotifikasiPage() {
  const [items, setItems] = useState<Notification[] | null>(null);
  const [error, setError] = useState("");

  const load = useCallback(() => {
    api<{ items: Notification[] }>("/api/notifications?limit=50")
      .then((json) => {
        setItems(json.items);
        setError("");
      })
      .catch((e: Error) => setError(e.message));
  }, []);

  useEffect(load, [load]);

  return (
    <Panel title="Notifikasi">
      <AsyncState loading={!items && !error} error={error} onRetry={load}>
        {items?.length ? (
          items.map((n) => (
            <div className="list-row" key={n.id}>
              <span className={n.isRead ? "list-dot read" : "list-dot"} />
              <div>
                {n.link ? <Link href={n.link}><strong>{n.title}</strong></Link> : <strong>{n.title}</strong>}
                <p>{n.message}</p>
              </div>
              <time>{fmtDateTime(n.createdAt)}</time>
            </div>
          ))
        ) : (
          <EmptyRow text="Belum ada notifikasi." />
        )}
      </AsyncState>
    </Panel>
  );
}
