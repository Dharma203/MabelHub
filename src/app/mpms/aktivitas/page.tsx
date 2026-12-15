"use client";

import { Panel } from "@/components/ui/panel";

import { ActivityTable } from "../activity-table";
import { WorkspaceState } from "../ui";

export default function AktivitasPage() {
  return (
    <WorkspaceState>
      {({ history }) => (
        <Panel kicker="200 terbaru" title="Riwayat Aktivitas">
          <ActivityTable rows={history} />
        </Panel>
      )}
    </WorkspaceState>
  );
}
