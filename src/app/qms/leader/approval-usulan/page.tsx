"use client";

import { RequestListPanel } from "../../qms-portal-ui";

export default function LeaderApprovalUsulanPage() {
  return (
    <RequestListPanel
      tipe="usulan"
      kicker="Approval"
      title="Approval Usulan Sales"
      detailBase="/qms/leader/approval-usulan"
      empty="Belum ada usulan sales untuk di-approve."
    />
  );
}
