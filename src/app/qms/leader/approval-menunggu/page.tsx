"use client";

import { approvalBucket } from "@/lib/approval-queue";

import { RequestListPanel } from "../../qms-portal-ui";

export default function LeaderApprovalMenungguPage() {
  return (
    <RequestListPanel
      tipe="request"
      approvalColumns
      flow
      kicker="Approval"
      title="Menunggu Approval"
      detailBase="/qms/leader/approval-request"
      filter={(r) => approvalBucket(r) === "menunggu"}
      empty="Belum ada request yang menunggu approval."
    />
  );
}
