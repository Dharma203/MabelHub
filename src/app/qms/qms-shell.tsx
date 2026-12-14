"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useMemo, useState } from "react";

import { useSession } from "@/components/session/SessionProvider";
import { countByStatus } from "@/lib/qms-tasks";

import { useQms } from "./qms-context";
import { QMS_MENU, titleFor } from "./qms-menu";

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
  const { user } = useSession();
  const { tasks, toast, notify } = useQms();
  const [open, setOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);

  async function onLogout() {
    if (loggingOut) return;
    setLoggingOut(true);
    try {
      const res = await fetch("/api/auth/logout", { method: "POST", credentials: "include" });
      if (!res.ok) throw new Error();
      router.replace("/");
    } catch {
      setLoggingOut(false);
      notify("Gagal logout, coba lagi");
    }
  }

  const badges = useMemo(() => {
    const c = countByStatus(tasks);
    return { inbox: c.Masuk, pending: c.Hold };
  }, [tasks]);

  const dateLabel = new Intl.DateTimeFormat("id-ID", {
    dateStyle: "full",
    timeZone: "Asia/Jakarta",
  }).format(new Date());
  const name = user?.fullName ?? "Pengguna";

  return (
    <div className={`qms${collapsed ? " collapsed" : ""}`}>
      <div className="app-shell">
        <aside className="sidebar" id="sidebar" style={open ? { transform: "translateX(0)" } : undefined}>
          <div className="brand">
            <div className="brand-mark" aria-hidden="true">Q</div>
            <div>
              <strong>MABEL QMS</strong>
              <span>Admin Specialist Workspace</span>
            </div>
          </div>
          <nav className="nav-menu" aria-label="Menu QMS">
            {QMS_MENU.map((group) => (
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
                      <span>{item.label}</span>
                      {count > 0 && <span className="nav-badge">{count}</span>}
                    </Link>
                  );
                })}
              </div>
            ))}
          </nav>
          <div className="sidebar-footer">
            <Link className="nav-item" href="/dashboard-response" title="Kembali ke MabelHub">
              <span className="nav-icon" aria-hidden="true">
                <svg viewBox="0 0 24 24"><path d="M20 11H7.83l5.59-5.59L12 4l-8 8 8 8 1.41-1.41L7.83 13H20v-2Z" /></svg>
              </span>
              <span>Kembali ke MabelHub</span>
            </Link>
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
              <span>{loggingOut ? "Keluar…" : "Logout"}</span>
            </button>
          </div>
        </aside>
        {open && <div className="sidebar-overlay" style={{ display: "block", position: "fixed", inset: 0, zIndex: 20, background: "rgba(8,26,51,.45)" }} onClick={() => setOpen(false)} />}

        <main className="main-content">
          <header className="topbar">
            <button className="menu-toggle" type="button" aria-label="Buka menu" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 6h18v2H3V6Zm0 5h18v2H3v-2Zm0 5h18v2H3v-2Z" /></svg>
            </button>
            <button className="icon-button sidebar-toggle-desktop" type="button" aria-label="Ciutkan sidebar" title="Ciutkan / lebarkan sidebar" onClick={() => setCollapsed((v) => !v)}>
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 6h18v2H3V6Zm0 5h12v2H3v-2Zm0 5h18v2H3v-2Z" /></svg>
            </button>
            <div>
              <p className="eyebrow" suppressHydrationWarning>{dateLabel}</p>
              <h1>{titleFor(pathname)}</h1>
            </div>
            <div className="topbar-actions">
              <Link className="icon-button" href="/qms/notifications" aria-label="Notifikasi" title="Notifikasi">
                <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9Zm-8 11h4a2 2 0 0 1-4 0Z" /></svg>
                <span className="notification-dot" />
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
          <div className="dashboard">{children}</div>
        </main>
      </div>
      <div className={`toast${toast ? " show" : ""}`} role="status">{toast}</div>
    </div>
  );
}
