"use client";

import { normalizeStatus } from "@/lib/e-procurement-status";

import { RequestListPanel, type RequestRow } from "../../qms-portal-ui";

const isOpen = (r: RequestRow) => ["Masuk", "Drafting"].includes(normalizeStatus(r.statusUsulan));

export default function EprocInboxPage() {
  return (
    <RequestListPanel
      tipe="request"
      approvalColumns
      kicker="Workspace"
      title="E-Procurement Inbox"
      detailBase="/qms/leader/eproc-inbox"
      filter={isOpen}
      empty="Tidak ada e-procurement yang baru masuk atau masih drafting."
    />
  );
}
