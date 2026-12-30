"use client";

import { approvalBucket } from "@/lib/approval-queue";

import { RequestListPanel } from "../../qms-portal-ui";

export default function LeaderApprovalSelesaiPage() {
  return (
    <RequestListPanel
      tipe="request"
      approvalColumns
      flow
      sphDownload
      kicker="Approval"
      title="Completed Approval"
      detailBase="/qms/leader/approval-request"
      filter={(r) => approvalBucket(r) === "selesai"}
      empty="Belum ada request yang dirilis."
    />
  );
}
