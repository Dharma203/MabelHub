"use client";

import { QmsApprovalDetail } from "../../qms-approval-detail";

/** Detail SPH Mandiri untuk Leader Specialist: hanya lihat. */
export default function SphMandiriInboxDetailPage() {
  return <QmsApprovalDetail viewOnly listHref="/qms/leader/sph-mandiri-inbox" listLabel="SPH Mandiri Inbox" />;
}
