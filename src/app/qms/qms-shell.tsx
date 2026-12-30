"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";

import { PortalScope } from "@/components/layout/portal-scope";
import { useSession } from "@/components/session/SessionProvider";
import { isLeaderRole } from "@/lib/roles";
import { canAccessQmsPath, portalOf } from "@/lib/qms-access";
import { countByStatus, isNewTask, isPendingTask, isRevisionTask } from "@/lib/qms-tasks";

import { useQms } from "./qms-context";
import { PortalChoices } from "../portal/portal-choices";
import { Modal } from "@/components/ui/modal";
import { LoginAsModal } from "./qms-login-as-modal";
import { getQmsMenu, titleFor } from "./qms-menu";

const SUBTITLE = {
  specialist: "Admin Specialist Workspace",
  sales: "Sales Workspace",
  leader: "Leader Workspace",
} as const;

const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase())
    .join("") || "?";

export function QmsShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { user, loading: sessionLoading } = useSession();
  const { tasks, toast, toastTone, holdToast, notify, unread } = useQms();
  const [open, setOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [loginAsOpen, setLoginAsOpen] = useState(false);
  const [portalOpen, setPortalOpen] = useState(false);
  const role = user?.role;
  // Selama sesi dimuat menu dikosongkan, supaya menu role lain tidak sempat tampil.
  const menu = useMemo(() => (role ? getQmsMenu(role) : []), [role]);
  const allowed = !sessionLoading && !!user && canAccessQmsPath(role, pathname);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  // Halaman di luar jatah role dialihkan ke dashboard, bukan 404.
  useEffect(() => {
    if (!sessionLoading && user && !canAccessQmsPath(role, pathname)) router.replace("/qms");
  }, [sessionLoading, user, role, pathname, router]);

  async function onStopImpersonating() {
    if (leaving) return;
    setLeaving(true);
    try {
      const res = await fetch("/api/auth/impersonate/stop", { method: "POST", credentials: "include" });
      if (res.status === 401) {
        router.replace("/");
        return;
      }
      if (!res.ok) throw new Error();
      // Muat penuh agar sesi dan data portal kembali ke superadmin.
      window.location.assign("/qms");
    } catch {
      setLeaving(false);
      notify("Gagal kembali ke superadmin, coba lagi", "error");
    }
  }

  async function onLogout() {
    if (loggingOut) return;
    setLoggingOut(true);
    try {
      const res = await fetch("/api/auth/logout", { method: "POST", credentials: "include" });
      if (!res.ok) throw new Error();
      router.replace("/");
    } catch {
      setLoggingOut(false);
      notify("Gagal logout, coba lagi", "error");
    }
  }

  const badges = useMemo(() => {
    const c = countByStatus(tasks);
    return { inbox: c.Masuk, pending: tasks.filter(isPendingTask).length, notif: unread, newTask: tasks.filter(isNewTask).length, revision: tasks.filter(isRevisionTask).length };
  }, [tasks, unread]);

  const dateLabel = new Intl.DateTimeFormat("id-ID", {
    dateStyle: "full",
    timeZone: "Asia/Jakarta",
  }).format(new Date());
  const name = user?.fullName ?? "Pengguna";

  return (
    <PortalScope className="qms-compact">
      <div className="app-shell">
        <aside className="sidebar" id="sidebar" style={open ? { transform: "translateX(0)" } : undefined}>
          <div className="brand">
            <div className="brand-mark" aria-hidden="true">Q</div>
            <div className="brand-text">
              <strong>QMS ONE</strong>
              <span>{role === "SUPERADMIN" ? "Superadmin Workspace" : role && SUBTITLE[portalOf(role)]}</span>
            </div>
          </div>
          <nav className="nav-menu" aria-label="Menu QMS">
            {menu.map((group) => (
              <div key={group.title}>
                <div className="nav-group">{group.title}</div>
                {group.items.map((item) => {
                  const active =
                    item.href === "/qms" ? pathname === "/qms" : pathname.startsWith(item.href);
                  const count = item.badge ? badges[item.badge] : 0;
                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      title={item.label}
                      className={`nav-item${active ? " active" : ""}`}
                      onClick={() => setOpen(false)}
                    >
                      <span className="nav-icon" aria-hidden="true">
                        <svg viewBox="0 0 24 24"><path d={item.icon} /></svg>
                      </span>
                      <span className="nav-label">{item.label}</span>
                      {count > 0 && <span className="nav-badge">{count}</span>}
                    </Link>
                  );
                })}
              </div>
            ))}
          </nav>
          <div className="sidebar-footer">
            {role === "SUPERADMIN" && !user?.impersonatedBy && (
              <button
                type="button"
                className="nav-item"
                style={{ width: "100%", border: 0, background: "transparent", cursor: "pointer" }}
                title="Login As"
                onClick={() => setLoginAsOpen(true)}
              >
                <span className="nav-icon" aria-hidden="true">
                  <svg viewBox="0 0 24 24"><path d="M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm0 2c-3.3 0-8 1.7-8 5v1h9.1a6 6 0 0 1 .9-5.9A12 12 0 0 0 12 14Zm7 0v3h-3v2h3v3l4-4-4-4Z" /></svg>
                </span>
                <span className="nav-label">Login As</span>
              </button>
            )}
            {(isLeaderRole(role) || role === "SUPERADMIN") && (
              <button
                type="button"
                className="nav-item"
                style={{ width: "100%", border: 0, background: "transparent", cursor: "pointer" }}
                title="Portal"
                onClick={() => setPortalOpen(true)}
              >
                <span className="nav-icon" aria-hidden="true">
                  <svg viewBox="0 0 24 24"><path d="M4 4h7v7H4V4Zm9 0h7v7h-7V4ZM4 13h7v7H4v-7Zm9 0h7v7h-7v-7Z" /></svg>
                </span>
                <span className="nav-label">Portal</span>
              </button>
            )}
            <button
              type="button"
              className="nav-item"
              style={{ width: "100%", border: 0, background: "transparent", cursor: "pointer", marginBottom: 0 }}
              title="Logout"
              disabled={loggingOut}
              onClick={onLogout}
            >
              <span className="nav-icon" aria-hidden="true">
                <svg viewBox="0 0 24 24"><path d="M17 7l-1.41 1.41L18.17 11H8v2h10.17l-2.58 2.58L17 17l5-5-5-5ZM4 5h8V3H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h8v-2H4V5Z" /></svg>
              </span>
              <span className="nav-label">{loggingOut ? "Keluar…" : "Logout"}</span>
            </button>
          </div>
        </aside>
        <div className={`sidebar-overlay${open ? " show" : ""}`} onClick={() => setOpen(false)} aria-hidden="true" />

        <main className="main-content">
          <header className="topbar">
            <button className="menu-toggle" type="button" aria-label="Buka menu" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 6h18v2H3V6Zm0 5h18v2H3v-2Zm0 5h18v2H3v-2Z" /></svg>
            </button>
            <div>
              <p className="eyebrow" suppressHydrationWarning>{dateLabel}</p>
              <h1>{titleFor(pathname)}</h1>
            </div>
            <div className="topbar-actions">
              <Link className="icon-button" href="/qms/notifications" aria-label={unread > 0 ? `Notifikasi, ${unread} belum dibaca` : "Notifikasi"} title="Notifikasi">
                <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9Zm-8 11h4a2 2 0 0 1-4 0Z" /></svg>
                {unread > 0 && <span className="notification-count">{unread > 99 ? "99+" : unread}</span>}
              </Link>
              <div className="profile-button">
                <div className="avatar">{initials(name)}</div>
                <div className="profile-copy">
                  <strong>{name}</strong>
                  <span>{user?.role?.replace(/_/g, " ") ?? "-"}</span>
                </div>
              </div>
            </div>
          </header>
          {user?.impersonatedBy && (
            <div className="impersonation-banner" role="status">
              <span>
                Login As <strong>{user.fullName}</strong> ({user.role.replace(/_/g, " ")}) · masuk dari{" "}
                {user.impersonatedBy.fullName}
              </span>
              <button type="button" onClick={onStopImpersonating} disabled={leaving}>
                {leaving ? "Memproses…" : "Kembali ke Superadmin"}
              </button>
            </div>
          )}
          <div className="dashboard">{allowed ? children : <div className="loading">Memuat…</div>}</div>
        </main>
      </div>
      {portalOpen && <Modal title="Pilih Portal" kicker={user?.fullName ? `Halo, ${user.fullName}` : undefined} onClose={() => setPortalOpen(false)}><PortalChoices /></Modal>}
      {loginAsOpen && <LoginAsModal onClose={() => setLoginAsOpen(false)} notify={notify} />}
      <div className={`toast ${toastTone}${toast ? " show" : ""}`} role="status" onMouseEnter={() => holdToast(true)} onMouseLeave={() => holdToast(false)}>{toast}</div>
    </PortalScope>
  );
}
