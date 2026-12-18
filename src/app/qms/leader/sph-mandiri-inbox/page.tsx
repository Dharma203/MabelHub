"use client";

import { RequestListPanel } from "../../qms-portal-ui";

export default function SphMandiriInboxPage() {
  return (
    <RequestListPanel
      tipe="usulan"
      hideStatus
      kicker="Workspace"
      title="SPH Mandiri Inbox"
      detailBase="/qms/leader/sph-mandiri-inbox"
      empty="Belum ada SPH Mandiri."
    />
  );
}
