"use client";

import { QmsApprovalDetail } from "../../qms-approval-detail";

/** Detail request untuk Leader Specialist: Overview dan Product Details, hanya lihat. */
export default function EprocInboxDetailPage() {
  return <QmsApprovalDetail viewOnly listHref="/qms/leader/eproc-inbox" listLabel="E-Procurement Inbox" />;
}
