"use client";

import { isLeaderRole } from "@/lib/roles";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState } from "react";

import { PortalScope } from "@/components/layout/portal-scope";
import { useSession } from "@/components/session/SessionProvider";
import { ErrorBox } from "@/components/ui/async-state";

import { useMpms } from "./mpms-context";
import { APPROVAL_MENU, MPMS_MENU, PURCHASING_MENU, titleFor } from "./mpms-menu";
import { APPROVAL_PATH, LETTER_PATH, canApprove, canOpen, canPurchase } from "./shared";

const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase())
    .join("") || "?";

const Icon = ({ d }: { d: string }) => (
  <svg viewBox="0 0 24 24" aria-hidden="true">
    <path d={d} />
  </svg>
);

const BUTTON_ITEM: React.CSSProperties = { width: "100%", border: 0, background: "transparent", cursor: "pointer" };

export function MpmsShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { user, loading: sessionLoading } = useSession();
  const { data } = useMpms();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const badges = {
    sph: data?.sph.filter((s) => s.released && !s.procurementId).length ?? 0,
    khusus: data?.data.flatMap((d) => d.requests).filter((r) => r.status === "PENDING").length ?? 0,
  };
  const name = user?.fullName ?? "Pengguna";
  const role = user?.role ?? "";
  // Leader hanya punya halaman Persetujuan; Superadmin melihat keduanya.
  const purchasingOnly = canPurchase(role) && !canOpen(role);
  const menu = [
    ...(canOpen(role) ? MPMS_MENU : []),
    ...(purchasingOnly ? [PURCHASING_MENU] : []),
    ...(canApprove(role) ? [APPROVAL_MENU] : []),
  ];
  const onApproval = pathname === APPROVAL_PATH || pathname.startsWith(`${APPROVAL_PATH}/`);
  const allowed = onApproval ? canApprove(role) : pathname === LETTER_PATH ? canPurchase(role) : canOpen(role);
  const dateLabel = new Intl.DateTimeFormat("id-ID", { dateStyle: "full", timeZone: "Asia/Jakarta" }).format(new Date());

  async function post(url: string, onDone: () => void) {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const res = await fetch(url, { method: "POST", credentials: "include" });
      if (!res.ok) throw new Error();
      onDone();
    } catch {
      setError("Permintaan gagal, coba lagi");
      setBusy(false);
    }
  }

  return (
    <PortalScope>
      <div className="app-shell">
        <aside className="sidebar" style={open ? { transform: "translateX(0)" } : undefined}>
          <div className="brand">
            <div className="brand-mark" aria-hidden="true">P</div>
            <div className="brand-text">
              <strong>PMS</strong>
              <span>{canOpen(role) ? "Admin Procurement" : purchasingOnly ? "Admin Purchasing" : "Leader"}</span>
            </div>
          </div>
          <nav className="nav-menu" aria-label="Menu MPMS">
            {menu.map((group) => (
              <div key={group.title}>
                <div className="nav-group">{group.title}</div>
                {group.items.map((item) => {
                  const active = item.href === "/mpms" ? pathname === "/mpms" : pathname.startsWith(item.href);
                  const count = item.badge ? badges[item.badge] : 0;
                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      title={item.label}
                      className={`nav-item${active ? " active" : ""}`}
                      onClick={() => setOpen(false)}
                    >
                      <span className="nav-icon"><Icon d={item.icon} /></span>
                      <span className="nav-label">{item.label}</span>
                      {count > 0 && <span className="nav-badge">{count}</span>}
                    </Link>
                  );
                })}
              </div>
            ))}
          </nav>
          <div className="sidebar-footer">
            {(role === "SUPERADMIN" || isLeaderRole(role)) && (
              <Link className="nav-item" href={isLeaderRole(role) ? "/dashboard-request" : "/dashboard-response"} title="Kembali ke MabelHub">
                <span className="nav-icon"><Icon d="M20 11H7.83l5.59-5.59L12 4l-8 8 8 8 1.41-1.41L7.83 13H20v-2Z" /></span>
                <span className="nav-label">Kembali ke MabelHub</span>
              </Link>
            )}
            <button
              type="button"
              className="nav-item"
              style={{ ...BUTTON_ITEM, marginBottom: 0 }}
              title="Logout"
              disabled={busy}
              onClick={() => post("/api/auth/logout", () => router.replace("/"))}
            >
              <span className="nav-icon"><Icon d="M17 7l-1.41 1.41L18.17 11H8v2h10.17l-2.58 2.58L17 17l5-5-5-5ZM4 5h8V3H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h8v-2H4V5Z" /></span>
              <span className="nav-label">Logout</span>
            </button>
          </div>
        </aside>
        {open && (
          <div
            style={{ position: "fixed", inset: 0, zIndex: 20, background: "rgba(8,26,51,.45)" }}
            onClick={() => setOpen(false)}
          />
        )}

        <main className="main-content">
          <header className="topbar">
            <button className="menu-toggle" type="button" aria-label="Buka menu" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
              <Icon d="M3 6h18v2H3V6Zm0 5h18v2H3v-2Zm0 5h18v2H3v-2Z" />
            </button>
            <div>
              <p className="eyebrow" suppressHydrationWarning>{dateLabel}</p>
              <h1>{titleFor(pathname)}</h1>
            </div>
            <div className="topbar-actions">
              {canOpen(role) && <Link className="icon-button" href="/mpms/notifikasi" aria-label="Notifikasi" title="Notifikasi">
                <Icon d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9Zm-8 11h4a2 2 0 0 1-4 0Z" />
              </Link>}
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
                Login As <strong>{user.fullName}</strong> · masuk dari {user.impersonatedBy.fullName}
              </span>
              <button type="button" disabled={busy} onClick={() => post("/api/auth/impersonate/stop", () => window.location.assign("/qms"))}>
                Kembali ke Superadmin
              </button>
            </div>
          )}
          <div className="dashboard">
            {error && <ErrorBox message={error} />}
            {sessionLoading ? (
              <div className="loading">Memuat…</div>
            ) : allowed ? (
              children
            ) : (
              <ErrorBox message={onApproval ? "Halaman ini khusus Leader." : "Halaman ini khusus Admin Procurement."} />
            )}
          </div>
        </main>
      </div>
    </PortalScope>
  );
}
