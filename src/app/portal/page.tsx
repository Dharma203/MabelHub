"use client";

import { PortalScope } from "@/components/layout/portal-scope";
import { Panel } from "@/components/ui/panel";
import { useSession } from "@/components/session/SessionProvider";

import { PortalChoices } from "./portal-choices";

/** Pilihan portal untuk Leader dan Superadmin setelah login. */
export default function PortalChoicePage() {
  const { user, loading } = useSession();
  if (loading) return <PortalScope><div className="loading">Memuat…</div></PortalScope>;

  return (
    <PortalScope>
      <main style={{ minHeight: "100vh", display: "grid", placeItems: "center", padding: 24 }}>
        <div style={{ width: "100%", maxWidth: 560 }}>
          <Panel kicker={user?.fullName ? `Halo, ${user.fullName}` : "Selamat datang"} title="Pilih Portal">
            <div className="panel-body">
              <PortalChoices />
            </div>
          </Panel>
        </div>
      </main>
    </PortalScope>
  );
}
