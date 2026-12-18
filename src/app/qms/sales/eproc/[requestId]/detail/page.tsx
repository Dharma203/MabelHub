"use client";

import { QmsApprovalDetail } from "../../../../leader/qms-approval-detail";

/** Detail request untuk Leader Sales: tab Overview dan Product Details, hanya lihat. */
export default function SalesEprocViewPage() {
  return <QmsApprovalDetail viewOnly listHref="/qms/sales/eproc" listLabel="Form Quotation" />;
}
