"use client";

import { useEffect, useMemo, useState } from "react";

import { Modal } from "@/components/ui/modal";
import { SearchBox } from "@/components/ui/search-box";
import type { ImpersonationCandidate } from "@/lib/impersonation";
import { ROLE_LABELS, type Role } from "@/lib/roles";

type Props = { onClose: () => void; notify: (message: string, tone?: "success" | "error") => void };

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
      notify(e instanceof Error ? e.message : "Login As gagal", "error");
    }
  }

  return (
    <Modal
      title={role ? "Pilih Akun" : "Login As — Pilih Role"}
      kicker={role ? `Langkah 2 dari 2 · ${ROLE_LABELS[role]}` : "Langkah 1 dari 2"}
      onClose={onClose}
      busy={!!busyId}
    >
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
            <SearchBox bare autoFocus value={q} onChange={setQ} label="Cari akun" placeholder="Cari nama atau username" />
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
    </Modal>
  );
}
