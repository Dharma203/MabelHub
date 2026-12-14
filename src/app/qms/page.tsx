"use client";

import Link from "next/link";

import { useSession } from "@/components/session/SessionProvider";
import { portalOf } from "@/lib/qms-access";

import { LeaderDashboard } from "./qms-leader-dashboard";
import { PortalDashboard } from "./qms-portal-ui";
import { Panel } from "@/components/ui/panel";
import { SpecialistDashboard } from "./qms-specialist-dashboard";

function SalesDashboard() {
  return (
    <PortalDashboard
      tipe="request"
      label="Request E-Procurement"
      listTitle="Request Saya"
      listHref="/qms/sales/eproc"
      extra={
        <Panel kicker="Pintasan" title="Buat Pengajuan">
          <div className="panel-body" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            <Link className="link-button" href="/qms/sales/eproc/baru">+ Request E-Procurement baru</Link>
            <Link className="link-button" href="/qms/sales/usulan/tambah">+ Usulan Sales baru</Link>
          </div>
        </Panel>
      }
    />
  );
}

export default function QmsDashboardPage() {
  const { user } = useSession();
  switch (portalOf(user?.role)) {
    case "sales":
      return <SalesDashboard />;
    case "leader":
      return <LeaderDashboard />;
    default:
      return <SpecialistDashboard />;
  }
}
