"use client";

import { useEffect, useMemo, useState } from "react";

import type { ImpersonationCandidate } from "@/lib/impersonation";
import { ROLE_LABELS, type Role } from "@/lib/roles";

type Props = { onClose: () => void; notify: (message: string) => void };

/** Dua langkah: pilih role, lalu pilih akun. Berhasil = muat ulang penuh ke portal akun itu. */
export function LoginAsModal({ onClose, notify }: Props) {
  const [candidates, setCandidates] = useState<ImpersonationCandidate[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [role, setRole] = useState<Role | null>(null);
  const [q, setQ] = useState("");
  const [busyId, setBusyId] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    (async () => {
      try {
        const res = await fetch("/api/auth/impersonate", { cache: "no-store", credentials: "include", signal: controller.signal });
        const json = (await res.json().catch(() => ({}))) as { data?: ImpersonationCandidate[]; error?: string };
        if (!res.ok) throw new Error(json.error ?? "Gagal memuat daftar akun");
        setCandidates(json.data ?? []);
      } catch (e) {
        if (e instanceof DOMException && e.name === "AbortError") return;
        setError(e instanceof Error ? e.message : "Gagal memuat daftar akun");
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    })();
    return () => controller.abort();
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && !busyId && onClose();
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose, busyId]);

  const roleCounts = useMemo(() => {
    const counts = new Map<Role, number>();
    for (const c of candidates) counts.set(c.role, (counts.get(c.role) ?? 0) + 1);
    return [...counts];
  }, [candidates]);

  const accounts = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return candidates.filter(
      (c) =>
        c.role === role &&
        (!needle || c.fullName.toLowerCase().includes(needle) || c.username.toLowerCase().includes(needle)),
    );
  }, [candidates, role, q]);

  async function loginAs(target: ImpersonationCandidate) {
    if (busyId) return;
    setBusyId(target._id);
    try {
      const res = await fetch("/api/auth/impersonate", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId: target._id }),
      });
      const json = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) throw new Error(json.error ?? "Login As gagal");
      // Muat penuh agar sesi, menu, dan data portal tidak membawa state superadmin.
      window.location.assign("/qms");
    } catch (e) {
      setBusyId("");
      notify(e instanceof Error ? e.message : "Login As gagal");
    }
  }

  return (
    <div className="modal-overlay" onMouseDown={(e) => e.target === e.currentTarget && !busyId && onClose()}>
      <div className="modal" role="dialog" aria-modal="true" aria-labelledby="login-as-title">
        <div className="modal-header">
          <div>
            <p className="panel-kicker">{role ? `Langkah 2 dari 2 · ${ROLE_LABELS[role]}` : "Langkah 1 dari 2"}</p>
            <h2 id="login-as-title">{role ? "Pilih Akun" : "Login As — Pilih Role"}</h2>
          </div>
          <button type="button" className="icon-button" aria-label="Tutup" onClick={onClose} disabled={!!busyId}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M18.3 5.7 12 12l6.3 6.3-1.4 1.4L10.6 13.4 4.3 19.7 2.9 18.3 9.2 12 2.9 5.7 4.3 4.3l6.3 6.3 6.3-6.3 1.4 1.4Z" /></svg>
          </button>
        </div>

        <div className="modal-body">
          {loading ? (
            <div className="loading">Memuat akun…</div>
          ) : error ? (
            <div className="error-box" role="alert">{error}</div>
          ) : !role ? (
            <>
              <p className="page-lead" style={{ margin: "0 0 12px" }}>
                Masuk langsung ke portal akun tanpa password. Sesi berlaku 4 jam.
              </p>
              {roleCounts.length === 0 ? (
                <div className="empty-state">Tidak ada akun yang bisa dimasuki.</div>
              ) : (
                <div className="role-grid">
                  {roleCounts.map(([r, n]) => (
                    <button key={r} type="button" className="role-card" onClick={() => setRole(r)}>
                      <strong>{ROLE_LABELS[r]}</strong>
                      <span>{n} akun</span>
                    </button>
                  ))}
                </div>
              )}
            </>
          ) : (
            <>
              <div className="table-tools" style={{ padding: "0 0 12px" }}>
                <button type="button" className="secondary-button" onClick={() => { setRole(null); setQ(""); }} disabled={!!busyId}>
                  ← Ganti role
                </button>
                <label className="search-box">
                  <svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M10 2a8 8 0 1 0 4.9 14.3l5.4 5.4 1.4-1.4-5.4-5.4A8 8 0 0 0 10 2Zm0 2a6 6 0 1 1 0 12 6 6 0 0 1 0-12Z" /></svg>
                  <input aria-label="Cari akun" placeholder="Cari nama atau username" value={q} onChange={(e) => setQ(e.target.value)} autoFocus />
                </label>
              </div>
              {accounts.length === 0 ? (
                <div className="empty-state">Tidak ada akun yang cocok.</div>
              ) : (
                <ul className="account-list">
                  {accounts.map((c) => (
                    <li key={c._id}>
                      <div>
                        <strong>{c.fullName}</strong>
                        <span>@{c.username}</span>
                      </div>
                      <button type="button" className="primary-button" disabled={!!busyId} onClick={() => loginAs(c)}>
                        {busyId === c._id ? "Masuk…" : "Masuk"}
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
