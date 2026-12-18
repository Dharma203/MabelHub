"use client";

import { RequestListPanel } from "../../qms-portal-ui";

export default function LeaderApprovalUsulanPage() {
  return (
    <RequestListPanel
      tipe="usulan"
      kicker="Approval"
      title="Approval SPH Mandiri"
      detailBase="/qms/leader/approval-usulan"
      empty="Belum ada SPH Mandiri untuk di-approve."
    />
  );
}
