"use client";

import Link from "next/link";

import { useSession } from "@/components/session/SessionProvider";
import { mabelHubPath, mpmsPath } from "@/lib/login-redirect";

/** Kartu pilihan portal; dipakai halaman /portal dan modal di sidebar QMS. */
export function PortalChoices() {
  const { user } = useSession();
  const choices = [
    { href: "/qms", name: "QMS", hint: "Quotation Management System: task, approval, dan pengajuan" },
    { href: mpmsPath(user?.role), name: "MPMS", hint: "Pengadaan proyek: SPH, costing, PR, dan monitoring" },
    { href: mabelHubPath(user?.role), name: "MabelHub", hint: "Dashboard, tracking, dan modul lainnya" },
  ];
  return (
    <div className="role-grid" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))" }}>
      {choices.map((c) => (
        <Link key={c.name} href={c.href} className="role-card" style={{ textDecoration: "none" }}>
          <strong>{c.name}</strong>
          <span>{c.hint}</span>
        </Link>
      ))}
    </div>
  );
}
