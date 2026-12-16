"use client";

import { RequestListPanel } from "../../qms-portal-ui";

export default function LeaderApprovalRequestPage() {
  return (
    <RequestListPanel
      tipe="request"
      approvalColumns
      kicker="Approval"
      title="Approval Request E-Procurement"
      detailBase="/qms/leader/approval-request"
      empty="Belum ada request untuk di-approve."
    />
  );
}
