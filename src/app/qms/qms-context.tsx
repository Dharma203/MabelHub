"use client";

import { usePathname } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";

import { useSession } from "@/components/session/SessionProvider";
import { portalOf } from "@/lib/qms-access";
import { deriveTasks, type QmsRequest, type QmsTask } from "@/lib/qms-tasks";

type QmsState = {
  tasks: QmsTask[];
  nowMs: number;
  loading: boolean;
  error: string;
  reload: () => void;
  /** Hijau untuk berhasil (bawaan), merah untuk gagal/validasi. */
  notify: (message: string, tone?: ToastTone) => void;
  toast: string;
  toastTone: ToastTone;
  holdToast: (hold: boolean) => void;
  /** Notifikasi QMS belum dibaca (badge sidebar & navbar). */
  unread: number;
  refreshUnread: () => void;
  /**
   * Panggil API tulis. Sukses: hasil dari server langsung dipasang ke daftar task
   * (tanpa menunggu muat ulang), lalu disinkronkan dengan server. Mengembalikan true bila ok.
   */
  act: (url: string, init: { method: string; body?: unknown }, success: string) => Promise<boolean>;
};

export type ToastTone = "success" | "error";

const Ctx = createContext<QmsState | null>(null);

const PAGE_SIZE = 100;
const MAX_PAGES = 5;
const POLL_MS = 30_000;

async function fetchAll(signal: AbortSignal): Promise<{ data: QmsRequest[]; serverNow: number }> {
  const data: QmsRequest[] = [];
  let serverNow = Date.now();
  for (let page = 1; page <= MAX_PAGES; page++) {
    const params = new URLSearchParams({ paginated: "1", page: String(page), pageSize: String(PAGE_SIZE) });
    const res = await fetch(`/api/e-procurement/requests?${params}`, { cache: "no-store", credentials: "include", signal });
    const json = (await res.json().catch(() => ({}))) as {
      data?: QmsRequest[];
      pagination?: { totalPages: number };
      serverNow?: string;
      error?: string;
    };
    if (!res.ok) throw new Error(json.error ?? "Gagal memuat task");
    data.push(...(json.data ?? []));
    if (json.serverNow) serverNow = new Date(json.serverNow).getTime();
    if (page >= (json.pagination?.totalPages ?? 1)) break;
  }
  return { data, serverNow };
}

/**
 * Gabungkan hasil tulis ke request lama. Item dibatasi pada item yang sudah terlihat
 * (cakupan kategori admin), dengan nilai dari server; field turunan yang tidak dikirim dipertahankan.
 */
function mergeUpdate(old: QmsRequest, next: QmsRequest): QmsRequest {
  const merged = { ...old, ...next };
  if (old.items && next.items) {
    const fresh = new Map(next.items.map((it) => [it.id, it]));
    merged.items = old.items.map((it) => ({ ...it, ...(fresh.get(it.id) ?? {}) }));
  }
  return merged;
}

export function QmsProvider({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const { user, loading: sessionLoading } = useSession();
  // Portal sales/leader memuat datanya sendiri; antrean task hanya untuk specialist/admin,
  // kecuali halaman bersama yang membacanya (harga, aktivitas). API membatasi isinya per role.
  const needsTasks = portalOf(user?.role) === "specialist" || pathname.startsWith("/qms/prices") || pathname.startsWith("/qms/activity");
  const fetchTasks = !sessionLoading && !!user && needsTasks;
  const [requests, setRequests] = useState<QmsRequest[]>([]);
  const [nowMs, setNowMs] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [toast, setToastText] = useState("");
  const [toastTone, setToastTone] = useState<ToastTone>("success");
  const [toastHeld, holdToast] = useState(false);
  const setToast = useCallback((message: string, tone: ToastTone = "success") => {
    setToastTone(tone);
    setToastText(message);
  }, []);
  const [unread, setUnread] = useState(0);
  const inflight = useRef<AbortController | null>(null);
  const loaded = useRef(false);

  /** Muat ulang dari server; hanya muat pertama yang menampilkan loading. Muat terbaru membatalkan yang lama. */
  const refresh = useCallback(async () => {
    inflight.current?.abort();
    const controller = new AbortController();
    inflight.current = controller;
    try {
      const { data, serverNow } = await fetchAll(controller.signal);
      setRequests(data);
      setNowMs(serverNow);
      setError("");
      loaded.current = true;
    } catch (e) {
      if (e instanceof DOMException && e.name === "AbortError") return;
      if (!loaded.current) setError(e instanceof Error ? e.message : "Gagal memuat task");
    } finally {
      if (inflight.current === controller) setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (sessionLoading) return;
    if (!fetchTasks) {
      setLoading(false);
      return;
    }
    setLoading(true);
    void refresh();
    return () => inflight.current?.abort();
  }, [refresh, fetchTasks, sessionLoading]);

  // Pindah halaman, tab kembali aktif, dan jeda berkala: data selalu mengikuti server.
  useEffect(() => {
    if (fetchTasks && loaded.current) void refresh();
  }, [pathname, refresh, fetchTasks]);

  useEffect(() => {
    if (!fetchTasks) return;
    const onVisible = () => document.visibilityState === "visible" && void refresh();
    const timer = setInterval(onVisible, POLL_MS);
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("focus", onVisible);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("focus", onVisible);
    };
  }, [refresh, fetchTasks]);

  const refreshUnread = useCallback(async () => {
    try {
      const res = await fetch("/api/notifications/unread-count?portal=qms", { cache: "no-store", credentials: "include" });
      const json = (await res.json().catch(() => ({}))) as { unreadCount?: number };
      if (res.ok) setUnread(json.unreadCount ?? 0);
    } catch {
      // badge hanya pelengkap; gagal muat dibiarkan
    }
  }, []);

  useEffect(() => {
    if (sessionLoading || !user) return;
    void refreshUnread();
    const timer = setInterval(() => document.visibilityState === "visible" && void refreshUnread(), POLL_MS);
    return () => clearInterval(timer);
  }, [refreshUnread, pathname, sessionLoading, user]);

  useEffect(() => {
    if (!toast || toastHeld) return;
    // Galat lebih lama agar sempat dibaca; kursor di atas pesan menahannya.
    const t = setTimeout(() => setToastText(""), toastTone === "error" ? 8000 : 2600);
    return () => clearTimeout(t);
  }, [toast, toastTone, toastHeld]);

  const tasks = useMemo(() => deriveTasks(requests, nowMs), [requests, nowMs]);
  const reload = useCallback(() => {
    setLoading(true);
    loaded.current = false;
    void refresh();
  }, [refresh]);
  const notify = useCallback((m: string, tone: ToastTone = "success") => setToast(m, tone), [setToast]);

  const act = useCallback<QmsState["act"]>(
    async (url, init, success) => {
      try {
        const res = await fetch(url, {
          method: init.method,
          credentials: "include",
          headers: { "Content-Type": "application/json" },
          body: init.body === undefined ? undefined : JSON.stringify(init.body),
        });
        const json = (await res.json().catch(() => ({}))) as { error?: string; data?: QmsRequest };
        if (!res.ok) {
          setToast(json.error ?? "Aksi gagal", "error");
          return false;
        }
        const updated = json.data;
        if (updated?.requestId) {
          // Tidak semua endpoint mengembalikan field turunan; yang tidak ada tetap memakai nilai lama.
          setRequests((prev) =>
            prev.map((r) => (r.requestId === updated.requestId ? mergeUpdate(r, updated) : r)),
          );
        }
        setToast(success);
        void refresh();
        return true;
      } catch {
        setToast("Jaringan bermasalah, coba lagi", "error");
        return false;
      }
    },
    [refresh],
  );

  return (
    <Ctx.Provider value={{ tasks, nowMs, loading, error, reload, notify, toast, toastTone, holdToast, unread, refreshUnread, act }}>{children}</Ctx.Provider>
  );
}

export function useQms(): QmsState {
  const v = useContext(Ctx);
  if (!v) throw new Error("useQms harus di dalam QmsProvider");
  return v;
}
