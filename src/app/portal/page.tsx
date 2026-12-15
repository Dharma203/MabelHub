"use client";

import Link from "next/link";

import { PortalScope } from "@/components/layout/portal-scope";
import { Panel } from "@/components/ui/panel";
import { useSession } from "@/components/session/SessionProvider";
import { mabelHubPath, mpmsPath } from "@/lib/login-redirect";

/** Pilihan portal untuk Leader dan Superadmin setelah login. */
export default function PortalChoicePage() {
  const { user, loading } = useSession();
  if (loading) return <PortalScope><div className="loading">Memuat…</div></PortalScope>;

  const choices = [
    { href: "/qms", name: "QMS", hint: "Quotation Management System: task, approval, dan pengajuan" },
    { href: mpmsPath(user?.role), name: "MPMS", hint: "Pengadaan proyek: SPH, costing, PR, dan monitoring" },
    { href: mabelHubPath(user?.role), name: "MabelHub", hint: "Dashboard, tracking, dan modul lainnya" },
  ];

  return (
    <PortalScope>
      <main style={{ minHeight: "100vh", display: "grid", placeItems: "center", padding: 24 }}>
        <div style={{ width: "100%", maxWidth: 560 }}>
          <Panel kicker={user?.fullName ? `Halo, ${user.fullName}` : "Selamat datang"} title="Pilih Portal">
            <div className="panel-body">
              <div className="role-grid" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))" }}>
                {choices.map((c) => (
                  <Link key={c.name} href={c.href} className="role-card" style={{ textDecoration: "none" }}>
                    <strong>{c.name}</strong>
                    <span>{c.hint}</span>
                  </Link>
                ))}
              </div>
            </div>
          </Panel>
        </div>
      </main>
    </PortalScope>
  );
}
