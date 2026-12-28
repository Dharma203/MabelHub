"use client";

import Link from "next/link";
import { useState, useEffect, useMemo } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import * as Icons from "lucide-react";
import type { LucideIcon } from "lucide-react";

import { PortalScope } from "@/components/layout/portal-scope";
import NotificationMenu from "@/components/modals/NotificationMenu";
import { useSession } from "@/components/session/SessionProvider";
import { getMenuByRole } from "@/lib/menu";
import type { Role, MenuSection } from "@/lib/menu";

const ROLE_LABEL: Partial<Record<Role, string>> = {
  SUPERADMIN: "Superadmin",
  ADMIN: "Admin",
  LEADER_SALES: "Leader Sales",
  LEADER_SPECIALIST: "Leader Specialist",
  TELEMARKETING: "Telemarketing",
  ADMIN_SALES: "Admin Sales",
  ADMIN_SPECIALIST: "Admin Specialist",
};

const iconOf = (name: string): LucideIcon =>
  (Icons as unknown as Record<string, LucideIcon | undefined>)[name] ?? Icons.Circle;

/** Sidebar MabelHub memakai gaya sidebar QMS (kelas `.qms .sidebar`); menu tetap dari `getMenuByRole`. */
export default function Sidebar() {
  const pathname = usePathname();
  const router = useRouter();
  const searchParams = useSearchParams();
  const { user, loading } = useSession();
  const [open, setOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);

  const role = user?.role as Role | undefined;
  const sections: MenuSection[] = useMemo(() => (role ? getMenuByRole(role) : []), [role]);

  useEffect(() => {
    setOpen(false);
  }, [pathname]);

  useEffect(() => {
    document.body.style.overflow = open ? "hidden" : "";
    return () => {
      document.body.style.overflow = "";
    };
  }, [open]);

  // Satu item aktif: query cocok > path persis > prefix terpanjang.
  const activeHref = useMemo(() => {
    if (!pathname) return null;
    const hrefs = sections.flatMap((s) => [...(s.href ? [s.href] : []), ...s.items.map((i) => i.href)]);

    for (const href of hrefs) {
      const [base, query] = href.split("?");
      if (pathname !== base || !query) continue;
      const params = new URLSearchParams(query);
      if (Array.from(params.entries()).every(([k, v]) => searchParams.get(k) === v)) return href;
    }

    const exact = hrefs.find((href) => href.split("?")[0] === pathname);
    if (exact) return exact;

    const prefix = hrefs
      .map((href) => ({ href, base: href.split("?")[0] }))
      .filter(({ base }) => base !== "/" && pathname.startsWith(`${base}/`))
      .sort((a, b) => b.base.length - a.base.length);
    return prefix[0]?.href ?? null;
  }, [pathname, searchParams, sections]);

  async function onLogout() {
    if (loggingOut) return;
    setLoggingOut(true);
    try {
      const res = await fetch("/api/auth/logout", { method: "POST", credentials: "include" });
      if (!res.ok) throw new Error();
      router.replace("/");
    } catch {
      setLoggingOut(false);
    }
  }

  if (loading) {
    return (
      <PortalScope className="mh-sidebar-scope">
        <aside className="sidebar" aria-busy="true" />
      </PortalScope>
    );
  }

  if (!user) return null;

  const name = user.fullName ?? "Pengguna";
  const initial = name.charAt(0).toUpperCase() || "U";

  return (
    <PortalScope className="mh-sidebar-scope">
      <header className="mh-mobilebar">
        <button className="menu-toggle" type="button" aria-label="Buka menu" aria-expanded={open} onClick={() => setOpen(true)}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 6h18v2H3V6Zm0 5h18v2H3v-2Zm0 5h18v2H3v-2Z" /></svg>
        </button>
        <strong>MabelHub</strong>
        <div className="mh-mobilebar-actions">
          <NotificationMenu />
          <div className="avatar" aria-hidden="true">{initial}</div>
        </div>
      </header>

      <aside className={`sidebar${open ? " open" : ""}`} id="sidebar">
        <div className="brand">
          <div className="brand-mark" aria-hidden="true">M</div>
          <div className="brand-text">
            <strong>MabelHub</strong>
            <span>Customer Relationship Management</span>
          </div>
        </div>

        <nav className="nav-menu" aria-label="Menu MabelHub">
          {sections.map((section) => {
            // Section tanpa sub-item adalah tautan langsung.
            const items = section.items.length > 0 || !section.href
              ? section.items
              : [{ label: section.title, href: section.href, icon: section.icon, roles: [] }];
            return (
              <div key={section.title}>
                <div className="nav-group">{section.title}</div>
                {items.map((item) => {
                  const Icon = iconOf(item.icon);
                  const active = item.href === activeHref;
                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      title={item.label}
                      aria-current={active ? "page" : undefined}
                      className={`nav-item${active ? " active" : ""}`}
                    >
                      <span className="nav-icon" aria-hidden="true">
                        <Icon />
                      </span>
                      <span className="nav-label">{item.label}</span>
                    </Link>
                  );
                })}
              </div>
            );
          })}
        </nav>

        <div className="sidebar-footer">
          <div className="sidebar-user" title={name}>
            <div className="avatar" aria-hidden="true">{initial}</div>
            <div className="nav-label sidebar-user-copy">
              <strong>{name}</strong>
              <span>{ROLE_LABEL[role as Role] ?? "Sales"}</span>
            </div>
          </div>
          <button
            type="button"
            className="nav-item"
            style={{ width: "100%", border: 0, background: "transparent", cursor: "pointer", marginBottom: 0 }}
            title="Logout"
            disabled={loggingOut}
            onClick={onLogout}
          >
            <span className="nav-icon" aria-hidden="true">
              <svg viewBox="0 0 24 24"><path d="M17 7l-1.41 1.41L18.17 11H8v2h10.17l-2.58 2.58L17 17l5-5-5-5ZM4 5h8V3H4a2 2 0 0 0-2 2v14h8v-2H4V5Z" /></svg>
            </span>
            <span className="nav-label">{loggingOut ? "Keluar…" : "Logout"}</span>
          </button>
        </div>
      </aside>
      <div className={`sidebar-overlay${open ? " show" : ""}`} onClick={() => setOpen(false)} aria-hidden="true" />
    </PortalScope>
  );
}
