"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";

import { fmtDateTime } from "@/lib/format-date";

import { useSession } from "@/components/session/SessionProvider";
import { portalOf } from "@/lib/qms-access";
import { notificationHref } from "@/lib/qms-notifications";

import { useQms } from "../qms-context";
import { useRequestRows } from "../qms-portal-ui";
import { ItemDoneBar } from "../qms-ui";
import { SphDownloadButton } from "../sph-download-button";
import { SearchBox } from "@/components/ui/search-box";
import { Pager } from "@/components/ui/data-table";
import { EmptyRow, Panel } from "@/components/ui/panel";

const LIMIT = 15;

type Notif = { id: string; title?: string; message?: string; type?: string; isRead?: boolean; link?: string; requestId?: string; kind?: string; createdAt?: string };

export default function NotificationsPage() {
  const router = useRouter();
  const { refreshUnread } = useQms();
  const { user } = useSession();
  const [items, setItems] = useState<Notif[]>([]);
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(1);
  const [q, setQ] = useState("");
  const [term, setTerm] = useState("");
  const [total, setTotal] = useState(0);
  const [error, setError] = useState("");
  // Sales melihat progres item dan unduhan SPH langsung di notifikasinya.
  const requests = useRequestRows("request", portalOf(user?.role) === "sales");

  useEffect(() => {
    const t = setTimeout(() => {
      setTerm(q.trim());
      setPage(1);
    }, 300);
    return () => clearTimeout(t);
  }, [q]);

  useEffect(() => {
    const controller = new AbortController();
    (async () => {
      try {
        const res = await fetch(`/api/notifications?portal=qms&limit=${LIMIT}&page=${page}&q=${encodeURIComponent(term)}`, { cache: "no-store", credentials: "include", signal: controller.signal });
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
  }, [page, term]);

  const open = useCallback(async (n: Notif) => {
    if (!n.isRead) {
      setItems((prev) => prev.map((x) => (x.id === n.id ? { ...x, isRead: true } : x)));
      await fetch(`/api/notifications/${n.id}/read`, { method: "PATCH", credentials: "include" }).catch(() => null);
      refreshUnread();
    }
    // Notifikasi lama belum menyimpan requestId; ambil dari teksnya.
    const requestId = n.requestId ?? /\d{3,}-[A-Z0-9]+-\d{8}-[A-Z]{2,4}/.exec(`${n.title} ${n.message}`)?.[0];
    const kind = n.kind ?? (/Usulan Sales|SPH Mandiri/.test(n.title ?? "") ? "proposal" : "request");
    const href = requestId ? notificationHref(portalOf(user?.role), { requestId, kind }) : n.link;
    if (href) router.push(href);
  }, [router, refreshUnread, user?.role]);

  const readAll = async () => {
    const res = await fetch("/api/notifications/read-all?portal=qms", { method: "POST", credentials: "include" }).catch(() => null);
    if (!res?.ok) return setError("Gagal menandai notifikasi");
    setItems((prev) => prev.map((x) => ({ ...x, isRead: true })));
    refreshUnread();
  };

  return (
    <Panel
      kicker="Pemberitahuan"
      title="Notifications"
      actions={<>
        <SearchBox bare value={q} onChange={setQ} label="Cari notifikasi" placeholder="Cari judul atau pesan" />
        {items.some((n) => !n.isRead) ? <button type="button" className="link-button" onClick={() => void readAll()}>Tandai semua dibaca</button> : null}
      </>}
    >
      {error && <div className="error-box" role="alert" style={{ margin: 16 }}>{error}</div>}
      {loading ? (
        <div className="loading">Memuat data…</div>
      ) : items.length === 0 ? (
        <EmptyRow text={term ? "Tidak ada notifikasi yang cocok." : "Belum ada notifikasi."} />
      ) : (
        items.map((n) => {
          const request = requests.rows.find((r) => r.requestId === n.requestId);
          return (
            <div key={n.id} className={`list-row notif-row${n.isRead ? "" : " unread"}`}>
              <button type="button" className="notif-main" onClick={() => void open(n)}>
                <span className={`list-dot${n.isRead ? " read" : ""}`} />
                <div>
                  <strong>{n.title ?? n.type ?? "Notifikasi"}</strong><p>{n.message}</p>
                  {request ? <ItemDoneBar items={request.items ?? []} /> : null}
                </div>
              </button>
              <div className="notif-side">
                <time>{fmtDateTime(n.createdAt)}</time>
                {request?.statusAkhir === "RILIS SPH" ? <SphDownloadButton requestId={request.requestId} /> : null}
              </div>
            </div>
          );
        })
      )}
      <Pager page={page} setPage={setPage} total={total} totalPages={Math.max(1, Math.ceil(total / LIMIT))} />
    </Panel>
  );
}
