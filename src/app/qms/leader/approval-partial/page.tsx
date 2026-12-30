"use client";

import { approvalBucket } from "@/lib/approval-queue";

import { RequestListPanel } from "../../qms-portal-ui";

export default function LeaderApprovalPartialPage() {
  return (
    <RequestListPanel
      tipe="request"
      approvalColumns
      flow
      sphDownload
      kicker="Approval"
      title="Partial Approval"
      detailBase="/qms/leader/approval-request"
      filter={(r) => approvalBucket(r) === "partial"}
      empty="Belum ada request partial."
    />
  );
}
